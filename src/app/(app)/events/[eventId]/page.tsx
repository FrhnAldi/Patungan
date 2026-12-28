import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CalendarDays, ChevronRight, MapPin, Plus, ReceiptText } from "lucide-react";
import { EventActions } from "@/components/events/event-actions";
import { EventStatusBadge } from "@/components/events/event-status";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import { NetPairCard, PendingNetCard } from "@/components/settlements/net-settlement";
import { PaymentMethodCard } from "@/components/settlements/payment-method-card";
import { groupByPayer, netPairs } from "@/lib/calculations/settlements";
import {
  getEvent,
  getEventTransactions,
  getGroup,
  getGroupMembers,
  getNetSettlements,
  getPaymentMethodsForUsers,
  getProfiles,
  getQrisUrls,
  getSettlementsForTransactions,
} from "@/lib/data/queries";
import { formatDate, formatRupiah } from "@/lib/formatters";
import { createClient, requireUser } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { uuidSchema } from "@/lib/validations";

export async function generateMetadata({ params }: PageProps<"/events/[eventId]">): Promise<Metadata> {
  const { eventId } = await params;
  if (!uuidSchema.safeParse(eventId).success) return { title: "Kegiatan" };
  const event = await getEvent(eventId);
  return { title: event?.title ?? "Kegiatan" };
}

export default async function EventDetailPage({ params }: PageProps<"/events/[eventId]">) {
  const { eventId } = await params;
  if (!uuidSchema.safeParse(eventId).success) notFound();
  const user = await requireUser();
  const event = await getEvent(eventId);
  if (!event) notFound();

  const [group, members, transactions] = await Promise.all([
    getGroup(event.group_id),
    getGroupMembers(event.group_id),
    getEventTransactions(eventId),
  ]);
  const txIds = transactions.map((t) => t.id);
  const [settlements, nets] = await Promise.all([getSettlementsForTransactions(txIds), getNetSettlements(eventId)]);

  const supabase = await createClient();
  const { data: myShares } = txIds.length
    ? await supabase.from("member_shares").select("total_owed").eq("user_id", user.id).in("transaction_id", txIds)
    : { data: [] };
  const myShare = ((myShares ?? []) as { total_owed: number }[]).reduce((s, r) => s + Number(r.total_owed), 0);

  const people = await getProfiles([
    ...members.map((m) => m.user_id),
    ...transactions.map((t) => t.payer_user_id),
    ...settlements.map((s) => s.debtor_user_id),
  ]);
  const name = (id: string) => (id === user.id ? "Kamu" : (people.get(id)?.display_name ?? "Anggota"));

  const eventTotal = transactions.reduce((s, t) => s + Number(t.total_amount), 0);
  const settleTotal = settlements.reduce((s, x) => s + Number(x.amount), 0);
  const settledAmount = settlements.filter((s) => s.status === "confirmed").reduce((s, x) => s + Number(x.amount), 0);
  const progress = settleTotal > 0 ? Math.round((settledAmount / settleTotal) * 100) : 0;

  const txTitle = new Map(transactions.map((t) => [t.id, t.title]));
  const payerGroups = groupByPayer(
    settlements.map((s) => ({
      ...s,
      transactionId: s.transaction_id,
      payerUserId: s.payer_user_id,
      debtorUserId: s.debtor_user_id,
      amount: Number(s.amount),
    })),
  );

  // Bayar bersih: pasangan yang saling berutang di kegiatan ini.
  const pairs = netPairs(
    settlements.map((s) => ({
      transactionId: s.transaction_id,
      payerUserId: s.payer_user_id,
      debtorUserId: s.debtor_user_id,
      amount: Number(s.amount),
      status: s.status,
      netId: s.net_id,
    })),
  );
  const pendingNets = nets.filter((n) => n.status === "reported");
  const doneNets = nets.filter((n) => n.status === "confirmed").slice(0, 5);
  // Rekening penerima selisih, hanya untuk pasangan yang perlu ditransfer oleh pengguna ini.
  const payToIds = pairs.filter((p) => p.fromUserId === user.id && p.net > 0).map((p) => p.toUserId);
  const payToMethods = await getPaymentMethodsForUsers(payToIds);
  const defaultMethod = new Map<string, (typeof payToMethods)[number]>();
  for (const m of payToMethods) if (!defaultMethod.has(m.user_id)) defaultMethod.set(m.user_id, m);
  const qris = await getQrisUrls(
    [...defaultMethod.values()].map((m) => m.qris_image_path ?? "").filter(Boolean),
  );
  const party = (id: string) => ({ id, name: name(id) });

  const isOwner = members.some((m) => m.user_id === user.id && m.role === "owner");
  const canDelete = isOwner || event.created_by === user.id;

  return (
    <div>
      <PageHeader
        back={`/groups/${event.group_id}`}
        eyebrow={group?.name}
        title={event.title}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4" aria-hidden /> {formatDate(event.event_date, { dateStyle: "full" })}
            </span>
            <EventStatusBadge status={event.status} />
          </span>
        }
        action={
          <>
            <EventActions eventId={eventId} groupId={event.group_id} status={event.status} canDelete={canDelete} />
            <LinkButton href={`/events/${eventId}/transactions/new`} icon={<Plus className="size-4" aria-hidden />}>
              Transaksi
            </LinkButton>
          </>
        }
      />
      {event.description ? <p className="-mt-3 mb-6 text-sm text-ink-soft">{event.description}</p> : null}

      {/* Ringkasan */}
      <section className="mb-8 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs font-medium text-muted">Total kegiatan</div>
          <Money amount={eventTotal} className="mt-1 block text-2xl font-semibold" />
          <div className="mt-1 text-xs text-muted">{transactions.length} transaksi</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-muted">Bagianmu</div>
          <Money amount={myShare} className="mt-1 block text-2xl font-semibold text-brand-700" />
          <div className="mt-1 text-xs text-muted">termasuk yang kamu bayar sendiri</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            Pelunasan <span className="tabular text-ink">{progress}%</span>
          </div>
          <div
            className="mt-3 h-1.5 overflow-hidden rounded-[2px] bg-line"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Persentase tagihan lunas"
          >
            <div className="h-full bg-brand-600 transition-[width]" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 text-xs text-muted">
            <Money amount={settledAmount} /> dari <Money amount={settleTotal} /> lunas
          </div>
        </Card>
      </section>

      {pairs.length > 0 || pendingNets.length > 0 ? (
        <section className="mb-8" aria-labelledby="net-title">
          <SectionTitle>
            <span id="net-title">Bayar bersih</span>
          </SectionTitle>
          <p className="-mt-1 mb-3 max-w-prose text-[13px] text-muted">
            Kalau dua orang saling berutang di kegiatan ini, utang yang lebih kecil dipotong dari yang lebih besar, jadi
            cukup satu kali transfer. Tagihan per transaksi tetap bisa dibayar satu per satu.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {pendingNets.map((n) => (
              <PendingNetCard
                key={n.id}
                netId={n.id}
                note={n.note}
                eventId={eventId}
                viewerId={user.id}
                from={party(n.from_user_id)}
                to={party(n.to_user_id)}
                gross={n.gross_amount}
                offset={n.offset_amount}
                net={n.net_amount}
              />
            ))}
            {pairs.map((p) => {
              const m = defaultMethod.get(p.toUserId);
              return (
                <NetPairCard
                  key={`${p.fromUserId}-${p.toUserId}`}
                  eventId={eventId}
                  viewerId={user.id}
                  from={party(p.fromUserId)}
                  to={party(p.toUserId)}
                  gross={p.gross}
                  offset={p.offset}
                  net={p.net}
                  even={p.even}
                  method={
                    p.fromUserId === user.id && p.net > 0 ? (
                      m ? (
                        <PaymentMethodCard
                          method={m}
                          qrisUrl={m.qris_image_path ? qris.get(m.qris_image_path) : undefined}
                          compact
                        />
                      ) : (
                        <p className="rounded-md border border-dashed border-line p-3 text-[13px] text-muted">
                          {name(p.toUserId)} belum menambahkan rekening atau QRIS. Tanyakan langsung tujuan transfernya.
                        </p>
                      )
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        <section>
          <SectionTitle>Transaksi</SectionTitle>
          {transactions.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="size-5" aria-hidden />}
              title="Belum ada transaksi"
              description="Tambahkan transaksi pertama, misalnya makan di restoran. Pembayar tiap transaksi bisa berbeda."
              action={
                <LinkButton href={`/events/${eventId}/transactions/new`} icon={<Plus className="size-4" aria-hidden />}>
                  Tambah transaksi
                </LinkButton>
              }
            />
          ) : (
            <ul className="space-y-3">
              {transactions.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/transactions/${t.id}`}
                    className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line/70 bg-surface p-4 transition-colors hover:border-line-strong"
                  >
                    <Avatar id={t.payer_user_id} name={people.get(t.payer_user_id)?.display_name ?? "?"} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-semibold">{t.title}</h3>
                        {t.status === "draft" ? <Badge className="bg-stone-100 text-stone-700">Draf</Badge> : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
                        <span>Dibayar {name(t.payer_user_id)}</span>
                        {t.location ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3" aria-hidden />
                            {t.location}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <Money amount={Number(t.total_amount)} className="font-semibold" />
                    <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <SectionTitle>Siapa transfer ke siapa</SectionTitle>
          {payerGroups.length === 0 ? (
            <p className="rounded-[var(--radius-card)] border border-dashed border-line p-5 text-sm text-muted">
              Tagihan transfer muncul setelah transaksi difinalisasi.
            </p>
          ) : (
            <div className="space-y-4">
              {payerGroups.map((g) => (
                <Card key={g.payerUserId} className="overflow-hidden">
                  <div className="flex items-center gap-3 border-b border-line bg-brand-50/60 px-4 py-3">
                    <Avatar id={g.payerUserId} name={people.get(g.payerUserId)?.display_name ?? "?"} size="sm" />
                    <div className="min-w-0 flex-1 text-sm font-semibold">
                      Transfer ke {g.payerUserId === user.id ? "kamu" : name(g.payerUserId)}
                    </div>
                    <Money amount={g.total} className="text-sm font-semibold" />
                  </div>
                  <ul className="divide-y divide-line">
                    {g.lines.map((l) => (
                      <li
                        key={l.id}
                        className={cn("flex items-center gap-3 px-4 py-3", l.debtor_user_id === user.id && "bg-coral-50/50")}
                      >
                        <Avatar id={l.debtor_user_id} name={people.get(l.debtor_user_id)?.display_name ?? "?"} size="xs" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                            {name(l.debtor_user_id)}
                            <ArrowRight className="size-3.5 text-muted" aria-hidden />
                            <Money amount={l.amount} />
                          </div>
                          <div className="truncate text-xs text-muted">
                            {txTitle.get(l.transaction_id)}
                            {l.net_id ? " · lewat bayar bersih" : ""}
                          </div>
                        </div>
                        <StatusBadge status={l.status} />
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          )}
          {doneNets.length > 0 ? (
            <div className="mt-6">
              <h3 className="mb-2 text-[13px] font-medium text-muted">Riwayat bayar bersih</h3>
              <ul className="divide-y divide-line rounded-lg border border-line bg-white text-[13px]">
                {doneNets.map((n) => (
                  <li key={n.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0 truncate">
                      {name(n.from_user_id)} → {name(n.to_user_id)}
                      <span className="text-muted"> · dipotong {formatRupiah(n.offset_amount)}</span>
                    </span>
                    <span className="tabular shrink-0 font-medium">{formatRupiah(n.net_amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
