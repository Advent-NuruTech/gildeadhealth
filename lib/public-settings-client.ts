"use client";

import type { ChatSettings, DeliveryOption, ProductCategory, ResourceTaxonomy } from "@/lib/types";

let taxonomyRequest: Promise<ResourceTaxonomy> | undefined;
let chatSettingsRequest: Promise<ChatSettings> | undefined;
let productCategoriesRequest: Promise<ProductCategory[]> | undefined;

function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  return fetch(path, init).then((response) => {
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
    return response.json() as Promise<T>;
  });
}

export function getPublicTaxonomy() {
  taxonomyRequest ??= fetchJson<ResourceTaxonomy>("/api/resource-categories")
    .catch((error) => {
      taxonomyRequest = undefined;
      throw error;
    });
  return taxonomyRequest;
}

export function getPublicChatSettings() {
  chatSettingsRequest ??= fetchJson<ChatSettings>("/api/chat")
    .catch((error) => {
      chatSettingsRequest = undefined;
      throw error;
    });
  return chatSettingsRequest;
}

export function getPublicDeliveryOptions() {
  return fetchJson<{ options: DeliveryOption[] }>("/api/delivery-options", { cache: "no-store" })
    .then(({ options }) => options);
}

export function getPublicProductCategories() {
  productCategoriesRequest ??= fetchJson<{ categories: ProductCategory[] }>("/api/product-categories")
    .then((response) => response.categories)
    .catch((error) => {
      productCategoriesRequest = undefined;
      throw error;
    });
  return productCategoriesRequest;
}
