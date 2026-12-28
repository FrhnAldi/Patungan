import { AppShell } from "@/components/layout/app-shell";
import { getPendingConfirmationCount } from "@/lib/data/queries";
import { getMyProfile, requireUser } from "@/lib/supabase/server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [profile, pendingCount] = await Promise.all([getMyProfile(), getPendingConfirmationCount(user.id)]);

  return (
    <AppShell
      user={{
        id: user.id,
        name: profile?.display_name ?? user.email ?? "Kamu",
        email: user.email ?? "",
        anonymous: user.is_anonymous ?? false,
      }}
      pendingCount={pendingCount}
    >
      {children}
    </AppShell>
  );
}
