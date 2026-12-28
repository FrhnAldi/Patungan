import type { Metadata } from "next";
import Link from "next/link";
import { StartForm } from "@/components/forms/auth-forms";
import { safeNext } from "@/lib/navigation";

export const metadata: Metadata = { title: "Mulai" };

export default async function StartPage({ searchParams }: PageProps<"/mulai">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  const joining = next.startsWith("/join/");

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">
        {joining ? "Gabung ke kelompok" : "Mulai patungan"}
      </h1>
      <p className="mb-7 mt-1.5 text-[15px] text-muted">
        Tanpa daftar dan tanpa kata sandi. Isi nama panggilanmu supaya teman tahu siapa yang bayar apa.
      </p>
      <StartForm next={next} />
      <p className="mt-6 border-t border-line pt-5 text-[13px] leading-relaxed text-muted">
        Akunmu tersimpan di browser ini. Pernah membuat akun dengan email?{" "}
        <Link
          href={`/login${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-ink underline underline-offset-4 hover:text-brand-700"
        >
          Masuk dengan email
        </Link>
      </p>
    </div>
  );
}
