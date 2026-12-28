import type { Metadata } from "next";
import { RegisterForm } from "@/components/forms/auth-forms";
import { safeNext } from "@/lib/navigation";

export const metadata: Metadata = { title: "Daftar" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">Buat akun</h1>
      <p className="mb-7 mt-1.5 text-[15px] text-muted">Setelah mendaftar, buat kelompok dan bagikan kode undangannya.</p>
      <RegisterForm next={next} />
    </div>
  );
}
