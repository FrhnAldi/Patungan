import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TransactionForm } from "@/components/transactions/transaction-form";
import { PageHeader } from "@/components/ui/misc";
import { getEvent, getGroupMembers, getTransaction } from "@/lib/data/queries";
import { requireUser } from "@/lib/supabase/server";
import { loadFormOptions } from "@/lib/transactions/form-data";
import { draftFromDetail, loadTransactionDetail } from "@/lib/transactions/load";
import { uuidSchema } from "@/lib/validations";

export const metadata: Metadata = { title: "Edit transaksi" };

export default async function EditTransactionPage({ params }: PageProps<"/transactions/[transactionId]/edit">) {
  const { transactionId } = await params;
  if (!uuidSchema.safeParse(transactionId).success) notFound();
  const user = await requireUser();
  const tx = await getTransaction(transactionId);
  if (!tx) notFound();
  const event = await getEvent(tx.event_id);
  if (!event) notFound();

  const groupMembers = await getGroupMembers(event.group_id);
  const isOwner = groupMembers.some((m) => m.user_id === user.id && m.role === "owner");
  const canEdit = tx.created_by === user.id || tx.payer_user_id === user.id || isOwner;
  if (!canEdit) {
    return (
      <div>
        <PageHeader back={`/transactions/${transactionId}`} title="Tidak bisa mengedit" />
        <p className="text-muted">
          Hanya pembuat transaksi, pembayar, atau owner kelompok yang dapat mengubah transaksi ini.
        </p>
      </div>
    );
  }

  const [{ members, methods }, detail] = await Promise.all([
    loadFormOptions(event.group_id),
    loadTransactionDetail(transactionId),
  ]);

  return (
    <div>
      <PageHeader back={`/transactions/${transactionId}`} eyebrow={event.title} title={`Edit: ${tx.title}`} />
      <TransactionForm
        eventId={event.id}
        members={members}
        methods={methods}
        currentUserId={user.id}
        initial={draftFromDetail(tx, detail)}
        isFinalized={tx.status === "finalized"}
        cancelHref={`/transactions/${transactionId}`}
      />
    </div>
  );
}
