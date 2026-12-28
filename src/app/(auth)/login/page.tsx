import type { Metadata } from "next";
import { LoginForm } from "@/components/forms/auth-forms";
import { safeNext } from "@/lib/navigation";

export const metadata: Metadata = { title: "Masuk" };

const NOTICES: Record<string, string> = {
  confirmed: "Email sudah dikonfirmasi. Silakan masuk.",
  "signed-out": "Kamu sudah keluar.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  const notice = typeof sp.notice === "string" ? NOTICES[sp.notice] : undefined;
  const error = sp.error === "auth" ? "Tautan masuk tidak valid atau sudah kedaluwarsa." : undefined;

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">Masuk</h1>
      <p className="mb-7 mt-1.5 text-[15px] text-muted">Lihat tagihan, kegiatan, dan siapa yang belum bayar.</p>
      {error ? (
        <div role="alert" className="mb-5 rounded-lg border border-coral-100 bg-coral-50 px-4 py-3 text-sm font-medium text-coral-700">
          {error}
        </div>
      ) : null}
      <LoginForm next={next} notice={notice} />
    </div>
  );
}
