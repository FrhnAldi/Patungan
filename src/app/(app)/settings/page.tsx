import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, LogOut, ShieldCheck, Smartphone, WalletCards } from "lucide-react";
import { ProfileForm } from "@/components/forms/profile-form";
import { Avatar } from "@/components/ui/avatar";
import { Card, SectionTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { getMyProfile, requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Profil & pengaturan" };

export default async function SettingsPage() {
  const user = await requireUser();
  const profile = await getMyProfile();
  const name = profile?.display_name ?? "";

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Profil" />

      <Card className="mb-6 flex items-center gap-4 p-5">
        <Avatar id={user.id} name={name || "?"} size="lg" />
        <div className="min-w-0">
          <div className="truncate text-lg font-semibold">{name}</div>
          <div className="truncate text-sm text-muted">{user.is_anonymous ? "Tanpa email · tersimpan di browser ini" : user.email}</div>
        </div>
      </Card>

      <div className="space-y-6">
        <section>
          <SectionTitle>Akun</SectionTitle>
          <Card className="p-5">
            <ProfileForm defaultName={name} />
          </Card>
        </section>

        <section>
          <SectionTitle>Pembayaran</SectionTitle>
          <Card>
            <Link
              href="/profile/payment-methods"
              className="flex items-center gap-3 rounded-[var(--radius-card)] p-4 transition-colors hover:bg-canvas"
            >
              <span className="flex size-10 items-center justify-center rounded-md border border-line bg-canvas text-ink-soft">
                <WalletCards className="size-5" aria-hidden />
              </span>
              <div className="flex-1">
                <div className="font-medium">Rekening & QRIS</div>
                <div className="text-sm text-muted">Tujuan transfer saat kamu membayar duluan</div>
              </div>
              <ChevronRight className="size-5 text-muted" aria-hidden />
            </Link>
          </Card>
        </section>

        <section>
          <SectionTitle>Pasang di HP</SectionTitle>
          <Card className="space-y-3 p-5 text-sm text-ink-soft">
            <div className="flex items-start gap-3">
              <Smartphone className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
              <div>
                <p>
                  <strong>Android (Chrome):</strong> menu ⋮ → <em>Instal aplikasi</em> / <em>Tambahkan ke layar utama</em>.
                </p>
                <p className="mt-1">
                  <strong>iPhone (Safari):</strong> tombol Bagikan → <em>Tambah ke Layar Utama</em>.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
              <p>
                Patungan hanya menghitung dan mencatat. Aplikasi tidak memindahkan uang, tidak mengakses rekening bank,
                dan tidak memverifikasi transfer secara otomatis.
              </p>
            </div>
          </Card>
        </section>

        {user.is_anonymous ? (
          <section>
            <SectionTitle>Akun tanpa login</SectionTitle>
            <Card className="p-5 text-sm leading-relaxed text-ink-soft">
              Akunmu tidak memakai email atau kata sandi dan hanya tersimpan di browser ini. Jika data/cookie browser
              dihapus atau kamu membuka aplikasi di perangkat lain, kamu akan memulai sebagai akun baru dan tidak bisa
              melihat kelompok lama. Untuk itu tombol keluar disembunyikan.
            </Card>
          </section>
        ) : (
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-line-strong bg-white text-sm font-medium text-coral-700 transition-colors hover:border-coral-100 hover:bg-coral-50"
          >
            <LogOut className="size-4" aria-hidden /> Keluar
          </button>
        </form>
        )}
      </div>
    </div>
  );
}
