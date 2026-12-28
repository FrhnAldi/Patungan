import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronRight, Plus, UsersRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { LinkButton } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState, Money } from "@/components/ui/misc";
import { EventCard } from "@/components/events/event-card";
import { getEventsForGroups, getMyGroups, getMySettlements, getProfiles } from "@/lib/data/queries";
import { formatRupiah } from "@/lib/formatters";
import { getMyProfile, requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Beranda" };

function BalanceCell({
  href,
  label,
  amount,
  note,
  tone,
}: {
  href: string;
  label: string;
  amount: number;
  note: string;
  tone: "owe" | "receive";
}) {
  return (
    <Link href={href} className="group block px-5 py-5 transition-colors hover:bg-canvas/70 sm:px-6 sm:py-6">
      <div className="flex items-center justify-between text-[13px] text-muted">
        <span className="inline-flex items-center gap-2">
          <span className={tone === "owe" ? "size-1.5 rounded-full bg-coral-500" : "size-1.5 rounded-full bg-brand-500"} aria-hidden />
          {label}
        </span>
        <ArrowRight className="size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </div>
      <div className="tabular mt-2 text-[28px] font-semibold leading-none tracking-[-0.025em] sm:text-[32px]">
        {formatRupiah(amount)}
      </div>
      <div className="mt-2 text-[13px] text-muted">{note}</div>
    </Link>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  const [profile, groups, settlements] = await Promise.all([
    getMyProfile(),
    getMyGroups(user.id),
    getMySettlements(user.id),
  ]);
  const events = await getEventsForGroups(
    groups.map((g) => g.id),
    6,
  );

  const open = settlements.filter((s) => s.status !== "confirmed");
  const iOwe = open.filter((s) => s.debtor_user_id === user.id);
  const owedToMe = open.filter((s) => s.payer_user_id === user.id);
  const oweTotal = iOwe.reduce((s, x) => s + Number(x.amount), 0);
  const receiveTotal = owedToMe.reduce((s, x) => s + Number(x.amount), 0);
  const needConfirm = owedToMe.filter((s) => s.status === "reported");
  const activeEvents = events.filter((e) => e.status === "active" || e.status === "draft").length;

  const people = await getProfiles(needConfirm.map((s) => s.debtor_user_id));
  const firstName = (profile?.display_name ?? "").split(" ")[0];

  const today = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Jakarta",
  }).format(new Date());

  return (
    <div className="space-y-10">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{today}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em] sm:text-[28px]">
            {firstName ? `Halo, ${firstName}` : "Ringkasan"}
          </h1>
        </div>
        <div className="flex gap-2">
          <LinkButton href="/events/new" icon={<Plus className="size-4" aria-hidden />} className="flex-1 sm:flex-none">
            Kegiatan baru
          </LinkButton>
          <LinkButton href="/groups/new" variant="outline" className="flex-1 sm:flex-none">
            Kelompok baru
          </LinkButton>
        </div>
      </header>

      {/* Ringkasan saldo */}
      <section aria-label="Ringkasan saldo" className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="grid divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <BalanceCell
            href="/settlements?tab=pay"
            label="Harus kamu bayar"
            amount={oweTotal}
            tone="owe"
            note={iOwe.length > 0 ? `${iOwe.length} tagihan belum lunas` : "Tidak ada tagihan terbuka"}
          />
          <BalanceCell
            href="/settlements?tab=receive"
            label="Akan kamu terima"
            amount={receiveTotal}
            tone="receive"
            note={owedToMe.length > 0 ? `${owedToMe.length} tagihan dari teman` : "Belum ada yang perlu ditagih"}
          />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line bg-canvas/60 px-5 py-2.5 text-[13px] text-muted">
          <span>
            <span className="tabular font-medium text-ink">{activeEvents}</span> kegiatan aktif
          </span>
          <span>
            <span className="tabular font-medium text-ink">{groups.length}</span> kelompok
          </span>
          {needConfirm.length > 0 ? (
            <span>
              <span className="tabular font-medium text-ink">{needConfirm.length}</span> menunggu konfirmasimu
            </span>
          ) : null}
        </div>
      </section>

      {needConfirm.length > 0 ? (
        <section>
          <SectionTitle>Menunggu konfirmasimu</SectionTitle>
          <Card className="divide-y divide-line">
            {needConfirm.slice(0, 5).map((s) => {
              const p = people.get(s.debtor_user_id);
              return (
                <Link
                  key={s.id}
                  href={`/transactions/${s.transaction_id}`}
                  className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-canvas"
                >
                  <Avatar id={s.debtor_user_id} name={p?.display_name ?? "?"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {p?.display_name} sudah transfer <Money amount={Number(s.amount)} />
                    </div>
                    <div className="truncate text-xs text-muted">
                      {s.transaction_title} · {s.event_title}
                    </div>
                  </div>
                  <span className="text-[13px] font-medium text-ink-soft">Periksa</span>
                  <ChevronRight className="size-4 text-muted" aria-hidden />
                </Link>
              );
            })}
          </Card>
        </section>
      ) : null}

      <section>
        <SectionTitle
          action={
            groups.length > 0 ? (
              <Link href="/groups" className="inline-flex items-center gap-0.5 text-sm text-muted hover:text-ink">
                Semua <ChevronRight className="size-4" aria-hidden />
              </Link>
            ) : null
          }
        >
          Kegiatan terbaru
        </SectionTitle>
        {groups.length === 0 ? (
          <EmptyState
            icon={<UsersRound className="size-5" aria-hidden />}
            title="Belum ada kelompok"
            description="Kelompok berisi orang-orang yang biasa patungan bersamamu. Buat satu, lalu bagikan kode undangannya."
            action={
              <LinkButton href="/groups/new" icon={<Plus className="size-4" aria-hidden />}>
                Buat kelompok
              </LinkButton>
            }
          />
        ) : events.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="size-5" aria-hidden />}
            title="Belum ada kegiatan"
            description="Kegiatan mengelompokkan beberapa transaksi, misalnya “Makan malam Jumat” atau “Liburan Bandung”."
            action={
              <LinkButton href="/events/new" icon={<Plus className="size-4" aria-hidden />}>
                Buat kegiatan
              </LinkButton>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {events.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
