import { FieldValue } from "firebase-admin/firestore";
import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { errorResponse, HttpError, requireAdmin } from "@/lib/auth";
import { DELIVERY_SETTINGS_TAG } from "@/lib/cache-tags";
import { isDeliveryOptions } from "@/lib/delivery-options";
import { firestore } from "@/lib/firestore";
import { readDeliveryOptions } from "@/lib/delivery-settings";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    return NextResponse.json({ options: await readDeliveryOptions() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    await requireAdmin(request);
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || !("options" in body) || !isDeliveryOptions(body.options)) {
      throw new HttpError(400, "Provide 1–20 delivery options with unique IDs, valid names and prices, and at least one active option.");
    }

    const options = body.options.map((option) => ({ ...option, label: option.label.trim() }));
    await firestore().collection("settings").doc("delivery").set({
      options,
      updatedAt: FieldValue.serverTimestamp(),
    });
    revalidateTag(DELIVERY_SETTINGS_TAG, { expire: 0 });
    return NextResponse.json({ options });
  } catch (error) {
    return errorResponse(error);
  }
}
