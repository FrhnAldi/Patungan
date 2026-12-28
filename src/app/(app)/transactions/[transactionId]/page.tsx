import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, FileClock, History, MapPin, Pencil, Trash2 } from "lucide-react";
import { PaymentMethodCard } from "@/components/settlements/payment-method-card";
import { SettlementActions } from "@/components/settlements/settlement-actions";
import { ActionButton } from "@/components/ui/action-button";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Badge, SETTLEMENT_STATUS, StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Money, PageHeader } from "@/components/ui/misc";
import { deleteTransactionAction } from "@/lib/actions/transactions";
import {
  getEvent,
  getGroupMembers,
  getPaymentMethodsByIds,
  getProfiles,
  getQrisUrls,
  getSettlementsForTransactions,
  getTransaction,
} from "@/lib/data/queries";
import { formatDateTime, formatRupiah } from "@/lib/formatters";
import { createClient, requireUser } from "@/lib/supabase/server";
import { loadTransactionDetail } from "@/lib/transactions/load";
import { cn } from "@/lib/utils";
import { uuidSchema } from "@/lib/validations";
import type { MemberShareRow, SettlementEventRow, SettlementStatus } from "@/types/db";

export async function generateMetadata({ params }: PageProps<"/transactions/[transactionId]">): Promise<Metadata> {
  const { transactionId } = await params;
  if (!uuidSchema.safeParse(transactionId).success) return { title: "Transaksi" };
  const tx = await getTransaction(transactionId);
  return { title: tx?.title ?? "Transaksi" };
}

const MODE_LABEL = { equal: "Bagi rata", by_item: "Per item", custom: "Porsi manual" } as const;
const ALLOC_LABEL = { equal: "dibagi rata", custom: "porsi manual", quantity: "per jumlah" } as const;
const ADJ_METHOD_LABEL = { proportional: "proporsional", equal: "rata", custom: "manual" } as const;

export default async function TransactionDetailPage({ params }: PageProps<"/transactions/[transactionId]">) {
  const { transactionId } = await params;
  if (!uuidSchema.safeParse(transactionId).success) notFound();
  const user = await requireUser();
  const tx = await getTransaction(transactionId);
  if (!tx) notFound();

  const supabase = await createClient();
  const [event, detail, settlements, sharesRes, eventsRes] = await Promise.all([
    getEvent(tx.event_id),
    loadTransactionDetail(transactionId),
    getSettlementsForTransactions([transactionId]),
    supabase.from("member_shares").select("*").eq("transaction_id", transactionId),
    supabase
      .from("settlement_events")
      .select("*")
      .eq("transaction_id", transactionId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  if (!event) notFound();
  const shares = ((sharesRes.data ?? []) as MemberShareRow[]).map((s) => ({
    ...s,
    item_subtotal: Number(s.item_subtotal),
    adjustment_total: Number(s.adjustment_total),
    total_owed: Number(s.total_owed),
  }));
  const history = (eventsRes.data ?? []) as SettlementEventRow[];

  const groupMembers = await getGroupMembers(event.group_id);
  const people = await getProfiles([
    tx.payer_user_id,
    ...shares.map((s) => s.user_id),
    ...history.map((h) => h.debtor_user_id),
    ...history.map((h) => h.actor_user_id ?? ""),
  ]);
  const nm = (id: string) => (id === user.id ? "Kamu" : (people.get(id)?.display_name ?? "Anggota"));

  const methods = await getPaymentMethodsByIds(tx.payment_method_id ? [tx.payment_method_id] : []);
  const method = tx.payment_method_id ? methods.get(tx.payment_method_id) : null;
  const qris = method?.qris_image_path ? await getQrisUrls([method.qris_image_path]) : new Map<string, string>();

  const isOwner = groupMembers.some((m) => m.user_id === user.id && m.role === "owner");
  const canEdit = tx.created_by === user.id || tx.payer_user_id === user.id || isOwner;
  const isPayer = tx.payer_user_id === user.id;
  const mySettlement = settlements.find((s) => s.debtor_user_id === user.id);
  const myShare = shares.find((s) => s.user_id === user.id);
  const settlementBy = new Map(settlements.map((s) => [s.debtor_user_id, s]));
  const payerName = isPayer ? "kamu" : nm(tx.payer_user_id);

  return (
    <div>
      <PageHeader
        back={`/events/${tx.event_id}`}
        eyebrow={
          <Link href={`/events/${tx.event_id}`} className="hover:underline">
            {event.title}
          </Link>
        }
        title={tx.title}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            {tx.location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-4" aria-hidden /> {tx.location}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-4" aria-hidden /> {formatDateTime(tx.created_at)}
            </span>
            <Badge className={tx.status === "finalized" ? "bg-brand-50 text-brand-800" : "bg-stone-100 text-stone-700"}>
              {tx.status === "finalized" ? "Final" : "Draf"}
            </Badge>
            <Badge className="border border-line bg-white text-ink-soft">{MODE_LABEL[tx.split_mode]}</Badge>
          </span>
        }
        action={
          canEdit ? (
            <>
              <ActionButton
                action={deleteTransactionAction.bind(null, transactionId, tx.event_id)}
                variant="outline"
                size="icon"
                icon={<Trash2 className="size-4" aria-hidden />}
                confirm={{
                  title: "Hapus transaksi ini?",
                  description:
                    "Item, pembagian, dan tagihan transfer terkait akan dihapus. Riwayat status pembayaran tetap tersimpan di log audit.",
                  confirmLabel: "Hapus",
                  danger: true,
                }}
              >
                <span className="sr-only">Hapus transaksi</span>
              </ActionButton>
              <LinkButton href={`/transactions/${transactionId}/edit`} variant="outline" icon={<Pencil className="size-4" aria-hidden />}>
                Edit
              </LinkButton>
            </>
          ) : null
        }
      />

      {tx.status === "draft" ? (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:flex-row sm:items-center">
          <FileClock className="size-5 shrink-0 text-stone-600" aria-hidden />
          <p className="flex-1 text-sm text-stone-700">
            Transaksi masih <strong>draf</strong>. Tagihan transfer belum dibuat sampai transaksi difinalisasi.
          </p>
          {canEdit ? (
            <LinkButton href={`/transactions/${transactionId}/edit`} size="sm">
              Lanjutkan
            </LinkButton>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {/* Tagihanku */}
          {mySettlement ? (
            <Card className="overflow-hidden">
              <div className="border-b border-line p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[13px] text-muted">Kamu perlu transfer ke {payerName}</div>
                    <div className="tabular mt-1.5 text-[32px] font-semibold leading-none tracking-[-0.025em]">
                      {formatRupiah(Number(mySettlement.amount))}
                    </div>
                  </div>
                  <StatusBadge status={mySettlement.status} />
                </div>
                {myShare ? (
                  <div className="mt-3 text-[13px] text-muted">
                    Item <Money amount={myShare.item_subtotal} />
                    {myShare.adjustment_total !== 0 ? (
                      <>
                        {" "}
                        {myShare.adjustment_total > 0 ? "+" : "−"} biaya/diskon{" "}
                        <Money amount={Math.abs(myShare.adjustment_total)} />
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="space-y-4 p-5">
                <PaymentMethodCard method={method} qrisUrl={method?.qris_image_path ? qris.get(method.qris_image_path) : undefined} />
                {mySettlement.status === "rejected" && mySettlement.note ? (
                  <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">
                    Ditolak: <span className="font-medium">{mySettlement.note}</span>
                  </p>
                ) : null}
                <div className="flex justify-end">
                  <SettlementActions
                    settlementId={mySettlement.id}
                    netId={mySettlement.net_id}
                    status={mySettlement.status}
                    role="debtor"
                    amount={Number(mySettlement.amount)}
                    counterpartName={nm(tx.payer_user_id)}
                  />
                </div>
              </div>
            </Card>
          ) : null}

          {/* Item */}
          <section>
            <SectionTitle>Rincian item</SectionTitle>
            <Card className="divide-y divide-line">
              {detail.items.map((item) => (
                <div key={item.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-muted">
                        {item.quantity} × {formatRupiah(item.unit_price)}
                        {item.participants.length > 1 ? ` · ${ALLOC_LABEL[item.allocation_mode]}` : ""}
                      </div>
                    </div>
                    <Money amount={item.line_total} className="font-medium" />
                  </div>
                  <ul className="mt-3 space-y-1.5 border-l border-line pl-3">
                    {item.participants.map((p) => (
                      <li
                        key={p.id}
                        className={cn(
                          "flex items-center gap-2 text-[13px]",
                          p.user_id === user.id ? "font-medium text-ink" : "text-ink-soft",
                        )}
                      >
                        <Avatar id={p.user_id} name={people.get(p.user_id)?.display_name ?? "?"} size="xs" />
                        <span className="min-w-0 flex-1 truncate">{nm(p.user_id)}</span>
                        <span className="tabular">{formatRupiah(p.allocated_amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {detail.adjustments.length > 0 ? (
                <div className="space-y-2 px-5 py-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted">Subtotal</span>
                    <Money amount={Number(tx.subtotal)} className="font-medium" />
                  </div>
                  {detail.adjustments.map((a) => (
                    <div key={a.id} className="flex justify-between gap-3">
                      <span className="text-muted">
                        {a.label} <span className="text-xs">({ADJ_METHOD_LABEL[a.allocation_method]})</span>
                      </span>
                      <span className={cn("tabular font-medium", a.type === "discount" && "text-brand-700")}>
                        {a.type === "discount" ? "−" : ""}
                        {formatRupiah(a.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="flex items-center justify-between px-5 py-4">
                <span className="font-semibold">Total</span>
                <Money amount={Number(tx.total_amount)} className="text-xl font-semibold" />
              </div>
            </Card>
          </section>

          {tx.notes ? (
            <section>
              <SectionTitle>Catatan</SectionTitle>
              <Card className="p-4 text-sm leading-relaxed text-ink-soft">{tx.notes}</Card>
            </section>
          ) : null}
        </div>

        <aside className="space-y-6">
          <section>
            <SectionTitle>Dibayar oleh</SectionTitle>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <Avatar id={tx.payer_user_id} name={people.get(tx.payer_user_id)?.display_name ?? "?"} />
                <div>
                  <div className="font-semibold">{nm(tx.payer_user_id)}</div>
                  <div className="text-xs text-muted">Menerima transfer dari anggota lain</div>
                </div>
              </div>
              {!mySettlement ? (
                <div className="mt-4">
                  <PaymentMethodCard
                    method={method}
                    qrisUrl={method?.qris_image_path ? qris.get(method.qris_image_path) : undefined}
                    compact
                  />
                </div>
              ) : null}
            </Card>
          </section>

          <section>
            <SectionTitle>
              Bagian per orang
            </SectionTitle>
            <Card className="divide-y divide-line">
              {shares
                .slice()
                .sort((a, b) => b.total_owed - a.total_owed)
                .map((s) => {
                  const st = settlementBy.get(s.user_id);
                  const isSelfPayer = s.user_id === tx.payer_user_id;
                  return (
                    <div key={s.user_id} className={cn("px-4 py-3", s.user_id === user.id && "bg-brand-50/40")}>
                      <div className="flex items-center gap-3">
                        <Avatar id={s.user_id} name={people.get(s.user_id)?.display_name ?? "?"} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{nm(s.user_id)}</div>
                          <div className="text-xs text-muted">
                            <Money amount={s.item_subtotal} />
                            {s.adjustment_total !== 0 ? (
                              <>
                                {s.adjustment_total > 0 ? " + " : " − "}
                                <Money amount={Math.abs(s.adjustment_total)} />
                              </>
                            ) : null}
                          </div>
                        </div>
                        <div className="text-right">
                          <Money amount={s.total_owed} className="block text-sm font-semibold" />
                          {isSelfPayer ? (
                            <span className="text-xs font-medium text-muted">Pembayar</span>
                          ) : st ? (
                            <StatusBadge status={st.status} />
                          ) : tx.status === "draft" ? (
                            <span className="text-xs text-muted">Draf</span>
                          ) : null}
                        </div>
                      </div>
                      {isPayer && st ? (
                        <div className="mt-2 flex justify-end">
                          <SettlementActions
                            settlementId={st.id}
                            netId={st.net_id}
                            status={st.status}
                            role="payer"
                            amount={Number(st.amount)}
                            counterpartName={nm(s.user_id)}
                            size="sm"
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
            </Card>
            {shares.length > 0 ? (
              <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                <AvatarStack people={shares.map((s) => ({ id: s.user_id, name: people.get(s.user_id)?.display_name ?? "?" }))} size="xs" />
                Total {formatRupiah(shares.reduce((a, s) => a + s.total_owed, 0))} = tagihan {formatRupiah(Number(tx.total_amount))}
              </div>
            ) : null}
          </section>

          {history.length > 0 ? (
            <section>
              <details className="group rounded-[var(--radius-card)] border border-line bg-surface">
                <summary className="flex h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  <History className="size-4 text-muted" aria-hidden /> Riwayat pembayaran
                  <span className="ml-auto text-xs font-medium text-muted group-open:hidden">Lihat</span>
                </summary>
                <ol className="space-y-3 border-t border-line px-4 py-4">
                  {history.map((h) => (
                    <li key={h.id} className="text-xs">
                      <div className="font-medium text-ink">
                        {describeEvent(h, nm)}
                      </div>
                      <div className="text-muted">
                        {formatDateTime(h.created_at)}
                        {h.actor_user_id ? ` · oleh ${nm(h.actor_user_id)}` : ""}
                        {h.note && h.new_status !== "unpaid" ? ` · “${h.note}”` : ""}
                      </div>
                    </li>
                  ))}
                </ol>
              </details>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function describeEvent(h: SettlementEventRow, nm: (id: string) => string): string {
  const who = nm(h.debtor_user_id);
  const label = (s: string | null) =>
    s && s in SETTLEMENT_STATUS ? SETTLEMENT_STATUS[s as SettlementStatus].label : (s ?? "");
  if (h.old_status == null) return `Tagihan ${who} dibuat: ${formatRupiah(Number(h.new_amount ?? 0))}`;
  if (h.new_status === "deleted") return `Tagihan ${who} dihapus`;
  if (h.old_amount != null && h.new_amount != null && Number(h.old_amount) !== Number(h.new_amount)) {
    return `Tagihan ${who} berubah ${formatRupiah(Number(h.old_amount))} → ${formatRupiah(Number(h.new_amount))}`;
  }
  return `${who}: ${label(h.old_status)} → ${label(h.new_status)}`;
}
