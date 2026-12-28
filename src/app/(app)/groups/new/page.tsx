import type { Metadata } from "next";
import { CreateGroupForm } from "@/components/groups/create-group-form";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Kelompok baru" };

export default function NewGroupPage() {
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Kelompok baru" subtitle="Setelah dibuat, kamu bisa langsung mengundang teman." back="/groups" />
      <Card className="p-5 sm:p-6">
        <CreateGroupForm />
      </Card>
    </div>
  );
}
