import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/layout/brand";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Setup" };

const STEPS = [
  "Buat project gratis di supabase.com.",
  "Buka SQL Editor, lalu jalankan semua file di supabase/migrations sesuai urutan nama (init, grants, net_settlements).",
  "Di Authentication → Sign In / Providers, nyalakan \"Allow anonymous sign-ins\" (mode tanpa login).",
  "Salin Project URL dan anon/publishable key dari Project Settings → API.",
  "Buat file .env.local di root proyek (lihat .env.example) dan isi kedua nilai tersebut.",
  "Hentikan lalu jalankan ulang npm run dev.",
];

export default function SetupPage() {
  if (isSupabaseConfigured()) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-10">
      <Logo />
      <h1 className="mt-10 text-2xl font-semibold tracking-[-0.02em]">Hubungkan ke Supabase</h1>
      <p className="mt-1.5 text-[15px] text-muted">
        Variabel lingkungan Supabase belum diisi. Langkah lengkapnya ada di README.md.
      </p>
      <ol className="mt-6 divide-y divide-line rounded-lg border border-line bg-white">
        {STEPS.map((s, i) => (
          <li key={s} className="flex gap-4 px-4 py-3.5">
            <span className="tabular w-5 shrink-0 pt-px font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
            <span className="text-sm leading-relaxed">{s}</span>
          </li>
        ))}
      </ol>
      <pre className="mt-4 overflow-x-auto rounded-lg border border-line bg-canvas p-4 font-mono text-[13px] text-ink-soft">
        {`NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...`}
      </pre>
    </main>
  );
}
