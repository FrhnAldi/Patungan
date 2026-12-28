import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarPlus, LogOut, Trash2, UserPlus } from "lucide-react";
import { EventCard } from "@/components/events/event-card";
import { ActionButton } from "@/components/ui/action-button";
import { Avatar } from "@/components/ui/avatar";
import { LinkButton } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { deleteGroupAction, leaveGroupAction } from "@/lib/actions/groups";
import { getEventsForGroups, getGroup, getGroupMembers } from "@/lib/data/queries";
import { formatDate } from "@/lib/formatters";
import { requireUser } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations";
import { JoinedToast } from "@/components/groups/joined-toast";

export async function generateMetadata({ params }: PageProps<"/groups/[groupId]">): Promise<Metadata> {
  const { groupId } = await params;
  if (!uuidSchema.safeParse(groupId).success) return { title: "Kelompok" };
  const group = await getGroup(groupId);
  return { title: group?.name ?? "Kelompok" };
}

export default async function GroupDetailPage({ params, searchParams }: PageProps<"/groups/[groupId]">) {
  const { groupId } = await params;
  const sp = await searchParams;
  if (!uuidSchema.safeParse(groupId).success) notFound();
  const user = await requireUser();
  const group = await getGroup(groupId);
  if (!group) notFound();

  const [members, events] = await Promise.all([getGroupMembers(groupId), getEventsForGroups([groupId])]);
  const me = members.find((m) => m.user_id === user.id);
  const isOwner = me?.role === "owner";

  return (
    <div>
      {sp.joined ? <JoinedToast name={group.name} /> : null}
      <PageHeader
        back="/groups"
        eyebrow={`${members.length} anggota`}
        title={group.name}
        action={
          <>
            <LinkButton href={`/groups/${groupId}/invite`} variant="outline" icon={<UserPlus className="size-4" aria-hidden />}>
              Undang
            </LinkButton>
            <LinkButton href={`/events/new?groupId=${groupId}`} icon={<CalendarPlus className="size-4" aria-hidden />}>
              Kegiatan baru
            </LinkButton>
          </>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <section>
          <SectionTitle>Kegiatan</SectionTitle>
          {events.length === 0 ? (
            <EmptyState
              icon={<CalendarPlus className="size-5" aria-hidden />}
              title="Belum ada kegiatan"
              description="Kegiatan mengumpulkan beberapa transaksi, misalnya makan lalu main bowling di hari yang sama."
              action={
                <LinkButton href={`/events/new?groupId=${groupId}`} icon={<CalendarPlus className="size-4" aria-hidden />}>
                  Buat kegiatan
                </LinkButton>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {events.map((e) => (
                <EventCard key={e.id} event={e} showGroup={false} />
              ))}
            </div>
          )}
        </section>

        <aside className="space-y-6">
          <div>
            <SectionTitle>Anggota</SectionTitle>
            <Card className="divide-y divide-line">
              {members.map((m) => (
                <div key={m.user_id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar id={m.user_id} name={m.profile.display_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 truncate text-sm font-semibold">
                      {m.profile.display_name}
                      {m.user_id === user.id ? <span className="font-medium text-muted">(kamu)</span> : null}
                    </div>
                    <div className="text-xs text-muted">Bergabung {formatDate(m.joined_at)}</div>
                  </div>
                  {m.role === "owner" ? <span className="rounded-[5px] border border-line px-1.5 text-[11px] text-muted">Owner</span> : null}
                </div>
              ))}
            </Card>
          </div>

          <div className="rounded-[var(--radius-card)] border border-line p-4">
            {isOwner ? (
              <ActionButton
                action={deleteGroupAction.bind(null, groupId)}
                variant="ghost"
                className="w-full justify-start text-coral-700 hover:bg-coral-50"
                icon={<Trash2 className="size-4" aria-hidden />}
                confirm={{
                  title: `Hapus kelompok “${group.name}”?`,
                  description:
                    "Semua kegiatan, transaksi, dan tagihan di kelompok ini ikut terhapus untuk semua anggota. Riwayat status pembayaran tetap tersimpan di log audit. Tindakan ini tidak bisa dibatalkan.",
                  confirmLabel: "Hapus",
                  danger: true,
                }}
              >
                Hapus kelompok
              </ActionButton>
            ) : (
              <ActionButton
                action={leaveGroupAction.bind(null, groupId)}
                variant="ghost"
                className="w-full justify-start text-coral-700 hover:bg-coral-50"
                icon={<LogOut className="size-4" aria-hidden />}
                confirm={{
                  title: "Keluar dari kelompok?",
                  description: "Kamu hanya bisa keluar jika semua tagihanmu di kelompok ini sudah lunas.",
                  confirmLabel: "Keluar",
                  danger: true,
                }}
              >
                Keluar dari kelompok
              </ActionButton>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
