import type { Metadata } from "next";
import { Logo } from "@/components/layout/brand";

export const metadata: Metadata = { title: "Offline" };
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <Logo />
      <p className="eyebrow mt-12">Tidak ada koneksi</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">Kamu sedang offline</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Data tagihan sengaja tidak disimpan di perangkat. Sambungkan internet lalu muat ulang halaman.
      </p>
      <div>
        <a
          href="/dashboard"
          className="mt-6 inline-flex h-11 items-center rounded-md bg-ink px-5 text-sm font-medium text-white hover:bg-[#33322d]"
        >
          Muat ulang
        </a>
      </div>
    </main>
  );
}
