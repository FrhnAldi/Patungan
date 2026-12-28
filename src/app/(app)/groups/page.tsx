import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus, UsersRound } from "lucide-react";
import { JoinGroupForm } from "@/components/groups/join-form";
import { LinkButton } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { getMyGroups } from "@/lib/data/queries";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Kelompok & Kegiatan" };

export default async function GroupsPage() {
  const user = await requireUser();
  const groups = await getMyGroups(user.id);

  return (
    <div>
      <PageHeader
        title="Kelompok"
        subtitle="Setiap kelompok punya anggota dan kegiatan sendiri."
        action={
          <LinkButton href="/groups/new" icon={<Plus className="size-4" aria-hidden />}>
            Kelompok baru
          </LinkButton>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <section>
          {groups.length === 0 ? (
            <EmptyState
              icon={<UsersRound className="size-5" aria-hidden />}
              title="Kamu belum punya kelompok"
              description="Buat kelompok baru atau masukkan kode undangan dari temanmu."
              action={
                <LinkButton href="/groups/new" icon={<Plus className="size-4" aria-hidden />}>
                  Buat kelompok
                </LinkButton>
              }
            />
          ) : (
            <ul className="space-y-3">
              {groups.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/groups/${g.id}`}
                    className="group flex items-center gap-4 rounded-[var(--radius-card)] border border-line/70 bg-surface p-4 transition-colors hover:border-line-strong"
                  >
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-base font-semibold text-ink-soft">
                      {g.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate font-medium">{g.name}</h2>
                        {g.role === "owner" ? (
                          <span className="rounded-[5px] border border-line px-1.5 text-[11px] text-muted">Owner</span>
                        ) : null}
                      </div>
                      <p className="text-sm text-muted">{g.member_count} anggota</p>
                    </div>
                    <ChevronRight className="size-5 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside>
          <SectionTitle>Punya kode undangan?</SectionTitle>
          <Card className="p-5">
            <JoinGroupForm />
          </Card>
        </aside>
      </div>
    </div>
  );
}
