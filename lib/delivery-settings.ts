import "server-only";

import { unstable_cache } from "next/cache";
import { DELIVERY_SETTINGS_TAG } from "@/lib/cache-tags";
import { DEFAULT_DELIVERY_OPTIONS, isDeliveryOptions } from "@/lib/delivery-options";
import { firestore, firestoreConfigured } from "@/lib/firestore";

export async function readDeliveryOptions() {
  if (!firestoreConfigured()) return DEFAULT_DELIVERY_OPTIONS;
  const document = await firestore().collection("settings").doc("delivery").get();
  if (!document.exists) return DEFAULT_DELIVERY_OPTIONS;
  const options = document.data()?.options;
  if (!isDeliveryOptions(options)) throw new Error("Stored delivery options are invalid.");
  return options;
}

export const getCachedDeliveryOptions = unstable_cache(
  readDeliveryOptions,
  ["delivery-options-v1"],
  { revalidate: 3600, tags: [DELIVERY_SETTINGS_TAG] },
);
