import type { Metadata } from "next";
import { UsersRound } from "lucide-react";
import { CreateEventForm } from "@/components/events/create-event-form";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { getMyGroups } from "@/lib/data/queries";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Kegiatan baru" };

export default async function NewEventPage({ searchParams }: PageProps<"/events/new">) {
  const user = await requireUser();
  const sp = await searchParams;
  const groups = await getMyGroups(user.id);
  const requested = typeof sp.groupId === "string" ? sp.groupId : undefined;
  const defaultGroup = groups.find((g) => g.id === requested)?.id ?? groups[0]?.id;

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader
        back={requested ? `/groups/${requested}` : "/dashboard"}
        title="Kegiatan baru"
        subtitle="Satu kegiatan bisa berisi beberapa transaksi dengan pembayar berbeda."
      />
      {groups.length === 0 ? (
        <EmptyState
          icon={<UsersRound className="size-5" aria-hidden />}
          title="Buat kelompok dulu"
          description="Kegiatan selalu berada di dalam kelompok agar hanya anggotanya yang bisa melihat."
          action={<LinkButton href="/groups/new">Buat kelompok</LinkButton>}
        />
      ) : (
        <Card className="p-5 sm:p-6">
          <CreateEventForm groups={groups.map((g) => ({ id: g.id, name: g.name }))} defaultGroupId={defaultGroup} />
        </Card>
      )}
    </div>
  );
}
