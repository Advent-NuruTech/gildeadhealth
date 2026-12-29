import type { DeliveryOption } from "@/lib/types";

export const DEFAULT_DELIVERY_OPTIONS: DeliveryOption[] = [
  { id: "pickup", label: "Pickup", fee: 0, type: "pickup", active: true },
  { id: "nairobi", label: "Nairobi", fee: 160, type: "delivery", active: true },
  { id: "near_nairobi", label: "Near Nairobi", fee: 200, type: "delivery", active: true },
  { id: "major_towns", label: "Major Towns", fee: 300, type: "delivery", active: true },
  { id: "upcountry", label: "Upcountry", fee: 350, type: "delivery", active: true },
];

export function getDeliveryOption(area: string, options: readonly DeliveryOption[]) {
  return options.find((option) => option.id === area && option.active);
}

export function isDeliveryOptions(value: unknown): value is DeliveryOption[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return false;
  const ids = new Set<string>();
  let hasActiveOption = false;
  for (const option of value) {
    if (!option || typeof option !== "object") return false;
    const item = option as Partial<DeliveryOption>;
    if (
      typeof item.id !== "string" ||
      !/^[a-z0-9][a-z0-9_-]{0,49}$/.test(item.id) ||
      ids.has(item.id) ||
      typeof item.label !== "string" ||
      !item.label.trim() ||
      item.label.trim().length > 80 ||
      typeof item.fee !== "number" ||
      !Number.isSafeInteger(item.fee) ||
      item.fee < 0 ||
      item.fee > 100_000 ||
      (item.type !== "pickup" && item.type !== "delivery") ||
      typeof item.active !== "boolean"
    ) return false;
    ids.add(item.id);
    if (item.active) hasActiveOption = true;
  }
  return hasActiveOption;
}
