import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { InviteShare } from "@/components/groups/invite-share";
import { ActionButton } from "@/components/ui/action-button";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { regenerateInviteAction } from "@/lib/actions/groups";
import { getGroup, getGroupMembers } from "@/lib/data/queries";
import { requireUser } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations";

export const metadata: Metadata = { title: "Undang anggota" };

export default async function InvitePage({ params, searchParams }: PageProps<"/groups/[groupId]/invite">) {
  const { groupId } = await params;
  const sp = await searchParams;
  if (!uuidSchema.safeParse(groupId).success) notFound();
  const user = await requireUser();
  const group = await getGroup(groupId);
  if (!group) notFound();
  const members = await getGroupMembers(groupId);
  const isOwner = members.some((m) => m.user_id === user.id && m.role === "owner");

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const link = `${proto}://${host}/join/${group.invite_code}`;

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader
        back={`/groups/${groupId}`}
        eyebrow={sp.created ? "Kelompok berhasil dibuat" : group.name}
        title="Undang teman"
        subtitle="Bagikan tautan atau kode ini. Teman perlu login/daftar dulu, lalu otomatis bergabung."
      />
      <Card className="overflow-hidden">
        <InviteShare code={group.invite_code} link={link} groupName={group.name} />
        {isOwner ? (
          <div className="border-t border-line bg-canvas/60 px-5 py-4">
            <ActionButton
              action={regenerateInviteAction.bind(null, groupId)}
              variant="ghost"
              size="sm"
              icon={<RefreshCw className="size-4" aria-hidden />}
              confirm={{
                title: "Buat kode undangan baru?",
                description: "Tautan dan kode lama tidak bisa dipakai lagi. Anggota yang sudah bergabung tidak terpengaruh.",
                confirmLabel: "Buat kode baru",
              }}
            >
              Buat ulang kode
            </ActionButton>
          </div>
        ) : null}
      </Card>
      <div className="mt-6 text-center">
        <LinkButton href={`/events/new?groupId=${groupId}`} variant="secondary">
          Lanjut buat kegiatan
        </LinkButton>
      </div>
    </div>
  );
}
