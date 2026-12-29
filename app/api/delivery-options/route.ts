import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth";
import { getCachedDeliveryOptions } from "@/lib/delivery-settings";

export async function GET() {
  try {
    const options = await getCachedDeliveryOptions();
    return NextResponse.json(
      { options: options.filter((option) => option.active) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
