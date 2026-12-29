"use client";

import { usePathname } from "next/navigation";
import Footer from "@/components/public/Footer";

export default function ConditionalFooter() {
  const pathname = usePathname();
  return pathname === "/checkout" ? null : <Footer />;
}
