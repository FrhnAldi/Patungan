import type { Metadata } from "next";
import { Landmark, QrCode, ShieldCheck, Star, Trash2, WalletCards } from "lucide-react";
import { AddMethodForms } from "@/components/payment-methods/add-method-forms";
import { QrisImage } from "@/components/settlements/qris-image";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { deleteMethodAction, setDefaultMethodAction } from "@/lib/actions/payment-methods";
import { getPaymentMethodsForUsers, getQrisUrls } from "@/lib/data/queries";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Rekening & QRIS" };

export default async function PaymentMethodsPage() {
  const user = await requireUser();
  const methods = await getPaymentMethodsForUsers([user.id]);
  const qris = await getQrisUrls(methods.map((m) => m.qris_image_path).filter((p): p is string => Boolean(p)));

  return (
    <div>
      <PageHeader
        back="/settings"
        title="Rekening & QRIS"
        subtitle="Tujuan transfer saat kamu membayar duluan. Hanya terlihat oleh anggota kelompokmu."
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <section>
          <SectionTitle>Tersimpan</SectionTitle>
          {methods.length === 0 ? (
            <EmptyState
              icon={<WalletCards className="size-5" aria-hidden />}
              title="Belum ada rekening/QRIS"
              description="Tambahkan minimal satu agar teman tahu harus transfer ke mana."
            />
          ) : (
            <ul className="space-y-3">
              {methods.map((m) => (
                <li key={m.id}>
                  <Card className="p-4">
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-ink-soft">
                        {m.type === "qris" ? <QrCode className="size-5" aria-hidden /> : <Landmark className="size-5" aria-hidden />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{m.label}</span>
                          {m.is_default ? (
                            <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                              <Star className="size-3" aria-hidden /> Utama
                            </Badge>
                          ) : null}
                        </div>
                        {m.type === "bank" ? (
                          <>
                            <div className="tabular mt-0.5 font-medium tracking-wide">{m.account_number}</div>
                            <div className="text-xs text-muted">
                              {m.bank_name} · a.n. {m.account_name}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-muted">QRIS{m.account_name ? ` · a.n. ${m.account_name}` : ""}</div>
                        )}
                      </div>
                    </div>
                    {m.type === "qris" && m.qris_image_path && qris.get(m.qris_image_path) ? (
                      <div className="max-w-56">
                        <QrisImage url={qris.get(m.qris_image_path) as string} label={m.label} compact />
                      </div>
                    ) : null}
                    <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-line pt-3">
                      {!m.is_default ? (
                        <ActionButton
                          action={setDefaultMethodAction.bind(null, m.id)}
                          variant="ghost"
                          size="sm"
                          icon={<Star className="size-4" aria-hidden />}
                        >
                          Jadikan utama
                        </ActionButton>
                      ) : null}
                      <ActionButton
                        action={deleteMethodAction.bind(null, m.id)}
                        variant="ghost"
                        size="sm"
                        className="text-coral-700 hover:bg-coral-50"
                        icon={<Trash2 className="size-4" aria-hidden />}
                        confirm={{
                          title: `Hapus ${m.label}?`,
                          description:
                            "Transaksi yang memakai metode ini tidak lagi menampilkan tujuan transfer. Nominal tagihan tidak berubah.",
                          confirmLabel: "Hapus",
                          danger: true,
                        }}
                      >
                        Hapus
                      </ActionButton>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex items-start gap-2 text-xs text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
            Jangan pernah memasukkan PIN, password, OTP, atau data kartu. Aplikasi hanya butuh nomor rekening atau gambar
            QRIS untuk menerima transfer.
          </p>
        </section>

        <section>
          <SectionTitle>Tambah baru</SectionTitle>
          <Card className="p-5">
            <AddMethodForms userId={user.id} />
          </Card>
        </section>
      </div>
    </div>
  );
}
