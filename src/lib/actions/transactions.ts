"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { calculateTransaction, SplitValidationError } from "@/lib/calculations/split";
import { createClient, requireUser } from "@/lib/supabase/server";
import { resolvePercentages, toCalculationInput, toRpcPayload, type TransactionDraft } from "@/lib/transactions/draft";
import { transactionDraftSchema, uuidSchema } from "@/lib/validations";

export type SaveResult = { error?: string; id?: string } | null;
export type SimpleResult = { error?: string; ok?: boolean; message?: string } | null;

/**
 * Hitung ulang di server (sumber kebenaran) lalu simpan secara atomik lewat RPC.
 * Status `finalized` membuat/menyesuaikan settlement dalam transaksi database yang sama.
 */
export async function saveTransactionAction(raw: unknown, status: "draft" | "finalized"): Promise<SaveResult> {
  await requireUser();
  const parsed = transactionDraftSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message ?? "Data transaksi tidak valid." };
  }
  if (status !== "draft" && status !== "finalized") return { error: "Status tidak valid." };

  const draft = resolvePercentages(parsed.data as TransactionDraft);
  let result;
  try {
    result = calculateTransaction(toCalculationInput(draft));
  } catch (err) {
    if (err instanceof SplitValidationError) return { error: err.message };
    throw err;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_transaction", {
    p_payload: toRpcPayload(draft, result, status),
  });
  if (error) return { error: error.message };

  const id = data as string;
  revalidatePath(`/events/${draft.eventId}`);
  revalidatePath(`/transactions/${id}`);
  revalidatePath("/dashboard");
  revalidatePath("/settlements");
  return { id };
}

export async function deleteTransactionAction(transactionId: string, eventId: string): Promise<SimpleResult> {
  await requireUser();
  const id = uuidSchema.safeParse(transactionId);
  if (!id.success) return { error: "Transaksi tidak valid." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_transaction", { p_transaction_id: id.data });
  if (error) return { error: error.message };
  revalidatePath("/dashboard");
  revalidatePath("/settlements");
  redirect(uuidSchema.safeParse(eventId).success ? `/events/${eventId}` : "/dashboard");
}

type SettlementOp = "report" | "confirm" | "reject" | "reopen";

const RPC: Record<SettlementOp, string> = {
  report: "report_settlement",
  confirm: "confirm_settlement",
  reject: "reject_settlement",
  reopen: "reopen_settlement",
};

const MESSAGES: Record<SettlementOp, string> = {
  report: "Laporan transfer terkirim. Menunggu konfirmasi penerima.",
  confirm: "Pembayaran dikonfirmasi lunas.",
  reject: "Laporan transfer ditolak.",
  reopen: "Konfirmasi dibatalkan.",
};

export async function updateSettlementAction(
  settlementId: string,
  op: SettlementOp,
  note?: string,
): Promise<SimpleResult> {
  await requireUser();
  const id = uuidSchema.safeParse(settlementId);
  if (!id.success || !(op in RPC)) return { error: "Data tidak valid." };
  const cleanNote = (note ?? "").trim().slice(0, 300) || null;

  const supabase = await createClient();
  const args: Record<string, unknown> = { p_settlement_id: id.data };
  if (op !== "reopen") args.p_note = cleanNote;
  const { error } = await supabase.rpc(RPC[op], args);
  if (error) return { error: error.message };

  revalidatePath("/settlements");
  revalidatePath("/dashboard");
  revalidatePath("/transactions/[transactionId]", "page");
  revalidatePath("/events/[eventId]", "page");
  return { ok: true, message: MESSAGES[op] };
}

export type NetOp = "report" | "confirm" | "reject" | "cancel";

/**
 * Bayar bersih (saling potong) dalam satu kegiatan.
 * - report: pihak yang utangnya lebih besar melapor sudah transfer selisihnya.
 * - confirm / reject: penerima selisih mengonfirmasi atau menolak.
 * - cancel: pelapor membatalkan sebelum dikonfirmasi.
 * Nominal dihitung ulang di database; klien hanya mengirim ID.
 */
export async function netSettlementAction(
  op: NetOp,
  args: { eventId: string; counterpartId?: string; netId?: string; note?: string },
): Promise<SimpleResult> {
  await requireUser();
  const eventId = uuidSchema.safeParse(args.eventId);
  if (!eventId.success) return { error: "Data tidak valid." };
  const note = (args.note ?? "").trim().slice(0, 300) || null;
  const supabase = await createClient();

  let message: string;
  if (op === "report") {
    const counterpart = uuidSchema.safeParse(args.counterpartId);
    if (!counterpart.success) return { error: "Data tidak valid." };
    const { error } = await supabase.rpc("report_net_settlement", {
      p_event_id: eventId.data,
      p_counterpart: counterpart.data,
      p_note: note,
    });
    if (error) return { error: error.message };
    message = "Bayar bersih dilaporkan. Menunggu konfirmasi penerima.";
  } else {
    const netId = uuidSchema.safeParse(args.netId);
    if (!netId.success) return { error: "Data tidak valid." };
    if (op === "confirm") {
      const { data, error } = await supabase.rpc("confirm_net_settlement", { p_net_id: netId.data, p_note: note });
      if (error) return { error: error.message };
      if (data === "cancelled") {
        revalidateSettlementPages();
        return { error: "Transaksi terkait berubah sejak dilaporkan, jadi bayar bersih dibatalkan. Hitung ulang dari halaman ini." };
      }
      message = "Bayar bersih dikonfirmasi. Semua tagihan terkait sudah lunas.";
    } else if (op === "reject") {
      const { error } = await supabase.rpc("reject_net_settlement", { p_net_id: netId.data, p_note: note });
      if (error) return { error: error.message };
      message = "Bayar bersih ditolak. Tagihan dibuka kembali.";
    } else {
      const { error } = await supabase.rpc("cancel_net_settlement", { p_net_id: netId.data });
      if (error) return { error: error.message };
      message = "Bayar bersih dibatalkan.";
    }
  }

  revalidateSettlementPages();
  return { ok: true, message };
}

function revalidateSettlementPages() {
  revalidatePath("/settlements");
  revalidatePath("/dashboard");
  revalidatePath("/transactions/[transactionId]", "page");
  revalidatePath("/events/[eventId]", "page");
}
