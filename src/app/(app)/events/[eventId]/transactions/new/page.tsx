import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TransactionForm } from "@/components/transactions/transaction-form";
import { PageHeader } from "@/components/ui/misc";
import { getEvent } from "@/lib/data/queries";
import { requireUser } from "@/lib/supabase/server";
import { loadFormOptions } from "@/lib/transactions/form-data";
import { uuidSchema } from "@/lib/validations";

export const metadata: Metadata = { title: "Tambah transaksi" };

export default async function NewTransactionPage({ params }: PageProps<"/events/[eventId]/transactions/new">) {
  const { eventId } = await params;
  if (!uuidSchema.safeParse(eventId).success) notFound();
  const user = await requireUser();
  const event = await getEvent(eventId);
  if (!event) notFound();
  const { members, methods } = await loadFormOptions(event.group_id);

  return (
    <div>
      <PageHeader back={`/events/${eventId}`} eyebrow={event.title} title="Tambah transaksi" />
      <TransactionForm
        eventId={eventId}
        members={members}
        methods={methods}
        currentUserId={user.id}
        cancelHref={`/events/${eventId}`}
      />
    </div>
  );
}
