import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, ChevronRight } from "lucide-react";
import { PaymentMethodCard } from "@/components/settlements/payment-method-card";
import { SettlementActions } from "@/components/settlements/settlement-actions";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import {
  getMySettlements,
  getPaymentMethodsByIds,
  getProfiles,
  getQrisUrls,
  type SettlementWithContext,
} from "@/lib/data/queries";
import { netPairs } from "@/lib/calculations/settlements";
import { formatDate, formatRupiah } from "@/lib/formatters";
import { requireUser } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { PaymentMethod } from "@/types/db";

export const metadata: Metadata = { title: "Tagihan" };

type Tab = "pay" | "receive" | "done";

function groupBy(list: SettlementWithContext[], key: (s: SettlementWithContext) => string) {
  const map = new Map<string, SettlementWithContext[]>();
  for (const s of list) {
    const k = key(s);
    map.set(k, [...(map.get(k) ?? []), s]);
  }
  return [...map.entries()]
    .map(([id, lines]) => ({ id, lines, total: lines.reduce((a, l) => a + Number(l.amount), 0) }))
    .sort((a, b) => b.total - a.total);
}

export default async function SettlementsPage({ searchParams }: PageProps<"/settlements">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab: Tab = sp.tab === "receive" || sp.tab === "done" ? sp.tab : "pay";

  const all = await getMySettlements(user.id);
  const open = all.filter((s) => s.status !== "confirmed");
  const toPay = open.filter((s) => s.debtor_user_id === user.id);
  const toReceive = open.filter((s) => s.payer_user_id === user.id);
  const done = all.filter((s) => s.status === "confirmed");

  const people = await getProfiles(all.flatMap((s) => [s.payer_user_id, s.debtor_user_id]));
  const name = (id: string) => people.get(id)?.display_name ?? "Anggota";

  const methodIds = toPay.map((s) => s.payment_method_id).filter((x): x is string => Boolean(x));
  const methods = tab === "pay" ? await getPaymentMethodsByIds(methodIds) : new Map<string, PaymentMethod>();
  const qrisPaths = [...methods.values()].map((m) => m.qris_image_path).filter((p): p is string => Boolean(p));
  const qris = tab === "pay" ? await getQrisUrls(qrisPaths) : new Map<string, string>();

  // Petunjuk bayar bersih: per kegiatan, orang yang saling berutang denganmu.
  const byEvent = new Map<string, SettlementWithContext[]>();
  for (const s of open) byEvent.set(s.event_id, [...(byEvent.get(s.event_id) ?? []), s]);
  const netHints = [...byEvent.entries()].flatMap(([eventId, lines]) =>
    netPairs(
      lines.map((l) => ({
        transactionId: l.transaction_id,
        payerUserId: l.payer_user_id,
        debtorUserId: l.debtor_user_id,
        amount: Number(l.amount),
        status: l.status,
        netId: l.net_id,
      })),
    ).map((p) => ({ ...p, eventId, eventTitle: lines[0]?.event_title ?? "" })),
  );

  const sum = (l: SettlementWithContext[]) => l.reduce((a, s) => a + Number(s.amount), 0);

  const tabs: { id: Tab; label: string; count: number; total: number; icon: typeof ArrowUpRight }[] = [
    { id: "pay", label: "Harus kubayar", count: toPay.length, total: sum(toPay), icon: ArrowUpRight },
    { id: "receive", label: "Harus kuterima", count: toReceive.length, total: sum(toReceive), icon: ArrowDownLeft },
    { id: "done", label: "Lunas", count: done.length, total: sum(done), icon: CheckCircle2 },
  ];

  return (
    <div>
      <PageHeader title="Tagihan" subtitle="Siapa harus transfer ke siapa, dikelompokkan per orang." />

      {netHints.length > 0 && tab !== "done" ? (
        <ul className="mb-6 divide-y divide-line rounded-lg border border-line bg-white">
          {netHints.map((h) => {
            const other = h.fromUserId === user.id ? h.toUserId : h.fromUserId;
            const text =
              h.net === 0
                ? `Kamu dan ${name(other)} saling impas`
                : h.fromUserId === user.id
                  ? `Cukup transfer ${formatRupiah(h.net)} ke ${name(other)}`
                  : `${name(other)} cukup transfer ${formatRupiah(h.net)} ke kamu`;
            return (
              <li key={`${h.eventId}-${other}`}>
                <Link
                  href={`/events/${h.eventId}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-canvas/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">Bayar bersih: {text}</div>
                    <div className="truncate text-xs text-muted">
                      {h.eventTitle} · utang {formatRupiah(h.gross)} dipotong {formatRupiah(h.offset)}
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      <nav aria-label="Jenis tagihan" className="mb-6 grid grid-cols-3 gap-2">
        {tabs.map((t) => {
          const active = t.id === tab;
          return (
            <Link
              key={t.id}
              href={`/settlements?tab=${t.id}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-lg border bg-white p-3 transition-colors sm:p-4",
                active ? "border-ink ring-1 ring-ink" : "border-line hover:border-line-strong",
              )}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted sm:text-sm">
                <t.icon
                  className={cn("size-4", t.id === "pay" ? "text-coral-600" : t.id === "done" ? "text-brand-600" : "text-muted")}
                  aria-hidden
                />
                <span className="truncate">{t.label}</span>
              </div>
              <Money amount={t.total} className="mt-1 block truncate text-base font-semibold sm:text-xl" />
              <div className="text-xs text-muted">{t.count} tagihan</div>
            </Link>
          );
        })}
      </nav>

      {tab === "pay" ? (
        toPay.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="size-5" aria-hidden />}
            title="Tidak ada utang"
            description="Semua tagihanmu sudah lunas atau sedang menunggu konfirmasi pembayar."
          />
        ) : (
          <div className="space-y-5">
            {groupBy(toPay, (s) => s.payer_user_id).map((g) => {
              const methodMap = new Map<string, PaymentMethod>();
              for (const l of g.lines) {
                const m = l.payment_method_id ? methods.get(l.payment_method_id) : undefined;
                if (m) methodMap.set(m.id, m);
              }
              const methodList = [...methodMap.values()];
              return (
                <Card key={g.id} className="overflow-hidden">
                  <div className="flex items-center gap-3 border-b border-line bg-coral-50/50 px-4 py-4 sm:px-5">
                    <Avatar id={g.id} name={name(g.id)} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-muted">Transfer ke</div>
                      <div className="truncate text-lg font-semibold">{name(g.id)}</div>
                    </div>
                    <Money amount={g.total} className="text-xl font-semibold text-coral-700" />
                  </div>
                  <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-[1fr_260px]">
                    <ul className="divide-y divide-line">
                      {g.lines.map((l) => (
                        <li key={l.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
                          <Link href={`/transactions/${l.transaction_id}`} className="min-w-0 flex-1 hover:underline">
                            <div className="truncate text-sm font-semibold">{l.transaction_title}</div>
                            <div className="truncate text-xs text-muted">
                              {l.event_title} · {formatDate(l.created_at)}
                            </div>
                          </Link>
                          <div className="flex items-center gap-2">
                            <Money amount={Number(l.amount)} className="text-sm font-semibold" />
                            <StatusBadge status={l.status} />
                          </div>
                          <div className="flex w-full justify-end">
                            <SettlementActions
                              settlementId={l.id}
                              netId={l.net_id}
                              status={l.status}
                              role="debtor"
                              amount={Number(l.amount)}
                              counterpartName={name(g.id)}
                              size="sm"
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="space-y-3">
                      {methodList.length === 0 ? (
                        <PaymentMethodCard method={null} />
                      ) : (
                        methodList.map((m) => (
                          <PaymentMethodCard
                            key={m.id}
                            method={m}
                            qrisUrl={m.qris_image_path ? qris.get(m.qris_image_path) : undefined}
                            compact
                          />
                        ))
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : null}

      {tab === "receive" ? (
        toReceive.length === 0 ? (
          <EmptyState
            icon={<ArrowDownLeft className="size-5" aria-hidden />}
            title="Belum ada yang perlu ditagih"
            description="Saat kamu membayar duluan untuk teman, tagihannya muncul di sini."
          />
        ) : (
          <div className="space-y-4">
            {groupBy(toReceive, (s) => s.debtor_user_id).map((g) => (
              <Card key={g.id} className="overflow-hidden">
                <div className="flex items-center gap-3 border-b border-line bg-brand-50/50 px-4 py-4 sm:px-5">
                  <Avatar id={g.id} name={name(g.id)} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-muted">Dari</div>
                    <div className="truncate text-lg font-semibold">{name(g.id)}</div>
                  </div>
                  <Money amount={g.total} className="text-xl font-semibold text-brand-700" />
                </div>
                <ul className="divide-y divide-line px-4 sm:px-5">
                  {g.lines.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                      <Link href={`/transactions/${l.transaction_id}`} className="min-w-0 flex-1 hover:underline">
                        <div className="truncate text-sm font-semibold">{l.transaction_title}</div>
                        <div className="truncate text-xs text-muted">
                          {l.event_title}
                          {l.status === "reported" && l.note ? ` · “${l.note}”` : ""}
                        </div>
                      </Link>
                      <Money amount={Number(l.amount)} className="text-sm font-semibold" />
                      <StatusBadge status={l.status} />
                      <div className="flex w-full justify-end">
                        <SettlementActions
                          settlementId={l.id}
                              netId={l.net_id}
                          status={l.status}
                          role="payer"
                          amount={Number(l.amount)}
                          counterpartName={name(g.id)}
                          size="sm"
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )
      ) : null}

      {tab === "done" ? (
        done.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="size-5" aria-hidden />}
            title="Belum ada tagihan lunas"
            description="Tagihan yang sudah dikonfirmasi penerima akan muncul di sini."
          />
        ) : (
          <Card className="divide-y divide-line">
            {done.map((l) => {
              const iPaid = l.debtor_user_id === user.id;
              const other = iPaid ? l.payer_user_id : l.debtor_user_id;
              return (
                <Link
                  key={l.id}
                  href={`/transactions/${l.transaction_id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-canvas"
                >
                  <Avatar id={other} name={name(other)} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">
                      {iPaid ? `Kamu → ${name(other)}` : `${name(other)} → kamu`}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {l.transaction_title} · {l.confirmed_at ? formatDate(l.confirmed_at) : ""}
                    </div>
                  </div>
                  <Money amount={Number(l.amount)} className="text-sm font-semibold" />
                  <StatusBadge status="confirmed" />
                </Link>
              );
            })}
          </Card>
        )
      ) : null}
    </div>
  );
}
