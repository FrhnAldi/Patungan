import { ImageResponse } from "next/og";
import { IconArt } from "@/lib/pwa/icon-art";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  // iOS menambahkan sudut membulat sendiri, jadi pakai latar penuh.
  return new ImageResponse(<IconArt size={180} maskable />, size);
}
