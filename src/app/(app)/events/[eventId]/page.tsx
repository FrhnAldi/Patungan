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
import { groupByPayer } from "@/lib/calculations/settlements";
import {
  getEvent,
  getEventTransactions,
  getGroup,
  getGroupMembers,
  getProfiles,
  getSettlementsForTransactions,
} from "@/lib/data/queries";
import { formatDate } from "@/lib/formatters";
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
  const settlements = await getSettlementsForTransactions(txIds);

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
                          <div className="truncate text-xs text-muted">{txTitle.get(l.transaction_id)}</div>
                        </div>
                        <StatusBadge status={l.status} />
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
