import { FieldValue, type DocumentData, type DocumentReference, type DocumentSnapshot, type FirestoreDataConverter, type QueryDocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { errorResponse, HttpError, requireAdmin, requireAuth } from "@/lib/auth";
import { PUBLIC_PRODUCTS_TAG } from "@/lib/cache-tags";
import { getDeliveryOption } from "@/lib/delivery-options";
import { getCachedDeliveryOptions } from "@/lib/delivery-settings";
import type { Product, ProductVariant } from "@/lib/types";
import {
  beginD1ReadModelUpdate,
  markD1ReadModelReady,
  syncD1ProductDocument,
} from "@/lib/d1-public-store";
import { firestore } from "@/lib/firestore";
import { sendOrderConfirmation } from "@/lib/order-confirmation-email";
import { notifyAdmins, notifySafely, notifyUser } from "@/lib/notifications";
import {
  createOrderNumber,
  orderTimestamps,
  serializeOrder,
  timestamp,
  validateOrderBody,
} from "@/lib/orders";

type ProductDocument = Product & DocumentData;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isProductVariant(value: unknown): value is ProductVariant {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string" &&
    typeof value.price === "number" && Number.isFinite(value.price) &&
    typeof value.stockQuantity === "number" && Number.isFinite(value.stockQuantity) &&
    (value.image === undefined || typeof value.image === "string");
}

function isProductDocument(value: DocumentData): value is ProductDocument {
  return typeof value.name === "string" && typeof value.slug === "string" &&
    typeof value.description === "string" && typeof value.category === "string" &&
    typeof value.price === "number" && Number.isFinite(value.price) &&
    Array.isArray(value.images) && value.images.every((image: unknown) => typeof image === "string") &&
    typeof value.inStock === "boolean" && typeof value.stockQuantity === "number" &&
    Number.isFinite(value.stockQuantity) && typeof value.featured === "boolean" &&
    (value.status === "active" || value.status === "inactive" || value.status === "draft") &&
    (value.variants === undefined || (Array.isArray(value.variants) && value.variants.every(isProductVariant)));
}

const productConverter: FirestoreDataConverter<ProductDocument> = {
  toFirestore: (product) => product,
  fromFirestore: (snapshot) => {
    const product = snapshot.data();
    if (!isProductDocument(product)) throw new Error("A stored product document is invalid");
    return product;
  },
};

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const body: unknown = await request.json().catch(() => null);
    const input = validateOrderBody(body);
    const delivery = getDeliveryOption(input.deliveryArea, await getCachedDeliveryOptions());
    if (!delivery) throw new HttpError(400, "That delivery option is no longer available. Refresh checkout and choose another option.");
    if (delivery.label !== input.deliveryLabel || delivery.fee !== input.deliveryFee || delivery.type !== input.deliveryType) {
      throw new HttpError(409, "Delivery details changed. Review the updated parcel price and submit your order again.");
    }
    const database = firestore();
    const orderReference = database.collection("orders").doc();
    const productsCollection = database.collection("products").withConverter(productConverter);
    const productReferences: DocumentReference<ProductDocument>[] = [...new Set(input.items.map((item) => item.product))].map((id) => productsCollection.doc(id));

    await database.runTransaction(async (transaction: Transaction) => {
      const products: DocumentSnapshot<ProductDocument>[] = await Promise.all(productReferences.map((reference) => transaction.get(reference)));
      const byId = new Map(products.map((product: DocumentSnapshot<ProductDocument>) => [product.id, product]));
      const updates = new Map<string, { variants?: Array<{ id: string; name: string; price: number; stockQuantity: number; image?: string }>; stockQuantity: number }>();
      const items = input.items.map((requested) => {
        const product = byId.get(requested.product);
        if (!product?.exists) throw new HttpError(400, "A product in your cart was not found");
        const data = product.data();
        if (!data) throw new HttpError(400, "A product in your cart was not found");
        const variants = Array.isArray(data.variants) ? data.variants : [];
        const update = updates.get(product.id) ?? { variants: variants.length ? variants.map((v: ProductVariant) => ({ ...v })) : undefined, stockQuantity: Number(data.stockQuantity ?? 0) };
        if (data.status !== "active") throw new HttpError(400, `Product ${String(data.name)} is unavailable`);
        const variant = update.variants?.find((v) => v.id === requested.variantId);
        if ((update.variants && !variant) || (!update.variants && requested.variantId)) throw new HttpError(400, `Please select an available option for ${String(data.name)}`);
        const stock = variant ? variant.stockQuantity : update.stockQuantity;
        if ((!variant && data.inStock !== true) || !Number.isFinite(stock) || stock < requested.quantity) throw new HttpError(400, `Insufficient stock for ${String(data.name)}${variant ? ` (${variant.name})` : ""}`);
        const price = Number(variant ? variant.price : data.price);
        if (!Number.isFinite(price) || price <= 0) throw new Error("A product has an invalid price");
        if (variant) variant.stockQuantity -= requested.quantity;
        else update.stockQuantity -= requested.quantity;
        updates.set(product.id, update);
        return { product: product.id, ...(variant ? { variantId: variant.id, variantName: variant.name } : {}), name: String(data.name ?? "Product"), price, quantity: requested.quantity, image: variant?.image || (Array.isArray(data.images) && typeof data.images[0] === "string" ? data.images[0] : "") };
      });
      for (const [id, update] of updates) {
        const stockQuantity = update.variants ? update.variants.reduce((sum: number, v: ProductVariant) => sum + v.stockQuantity, 0) : update.stockQuantity;
        const product = byId.get(id);
        if (!product) throw new Error("An updated product was not loaded in the checkout transaction");
        transaction.update(product.ref, { ...(update.variants ? { variants: update.variants } : {}), stockQuantity, inStock: stockQuantity > 0, updatedAt: FieldValue.serverTimestamp() });
      }
      const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const shipping = delivery.fee;
      transaction.set(orderReference, {
        userId: user.uid,
        orderNumber: createOrderNumber(),
        customer: input.customer,
        items,
        subtotal,
        shipping,
        total: subtotal + shipping,
        deliveryArea: delivery.id,
        deliveryLabel: delivery.label,
        deliveryType: delivery.type,
        mpesaCode: input.mpesaCode,
        deliveryFeePending: false,
        paymentMethod: "mpesa",
        paymentStatus: "pending",
        orderStatus: "pending",
        shippingMethod: delivery.type === "pickup" ? "pickup" : "standard",
        ...(input.notes ? { notes: input.notes } : {}),
        ...orderTimestamps(),
      });
    });

    const syncD1 = await beginD1ReadModelUpdate("products");
    if (syncD1) {
      try {
        const updatedProducts = await database.getAll(...productReferences);
        await Promise.all(updatedProducts.map(syncD1ProductDocument));
        await markD1ReadModelReady("products");
      } catch (error) {
        console.error("Order completed safely in Firestore; D1 product projection remains disabled until resynchronized.", error);
      }
    }

    revalidateTag(PUBLIC_PRODUCTS_TAG, { expire: 0 });
    const order = serializeOrder(await orderReference.get());
    notifySafely(Promise.all([
      notifyUser(user.uid, {
        kind: "order",
        title: "Order received",
        body: `Your order ${order.orderNumber} has been received and is awaiting confirmation.`,
        href: "/account",
      }),
      notifyAdmins({
        kind: "order",
        title: "New order received",
        body: `${order.customer.name} placed ${order.orderNumber} for KES ${order.total.toLocaleString("en-KE")}.`,
        href: "/admin/orders?status=pending",
      }),
    ]), `order ${order.id}`);
    let confirmationEmailSent = false;
    try {
      await sendOrderConfirmation(order);
      confirmationEmailSent = true;
    } catch (error) {
      console.error("Order created but confirmation email failed", order.id, error);
    }
    return NextResponse.json({ ...order, confirmationEmailSent }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const status = request.nextUrl.searchParams.get("status")?.trim() ?? "";
    const paymentStatus = request.nextUrl.searchParams.get("paymentStatus")?.trim() ?? "";
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get("limit")) || 20));
    const snapshot = await firestore().collection("orders").get();
    const matching = snapshot.docs
      .filter((document: QueryDocumentSnapshot<DocumentData>) => !status || document.data().orderStatus === status)
      .filter((document: QueryDocumentSnapshot<DocumentData>) => !paymentStatus || document.data().paymentStatus === paymentStatus)
      .sort((left: QueryDocumentSnapshot<DocumentData>, right: QueryDocumentSnapshot<DocumentData>) => timestamp(right.data().createdAt) - timestamp(left.data().createdAt));
    const total = matching.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.min(page, totalPages);
    const orders = matching.slice((currentPage - 1) * limit, currentPage * limit).map(serializeOrder);
    return NextResponse.json({ orders, totalPages, currentPage, total });
  } catch (error) {
    return errorResponse(error);
  }
}
