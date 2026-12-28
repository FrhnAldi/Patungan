import "server-only";

import { createClient } from "@/lib/supabase/server";
import type {
  AdjustmentAllocationRow,
  AdjustmentRow,
  ItemParticipantRow,
  TransactionItemRow,
  TransactionRow,
} from "@/types/db";
import { emptyItem, type DraftAdjustment, type DraftItem, type TransactionDraft } from "./draft";

export interface TransactionDetail {
  items: (TransactionItemRow & { participants: ItemParticipantRow[] })[];
  adjustments: (AdjustmentRow & { allocations: AdjustmentAllocationRow[] })[];
}

export async function loadTransactionDetail(transactionId: string): Promise<TransactionDetail> {
  const supabase = await createClient();
  const [{ data: items }, { data: adjustments }] = await Promise.all([
    supabase.from("transaction_items").select("*").eq("transaction_id", transactionId).order("position"),
    supabase.from("transaction_adjustments").select("*").eq("transaction_id", transactionId).order("position"),
  ]);
  const itemRows = (items ?? []) as TransactionItemRow[];
  const adjRows = (adjustments ?? []) as AdjustmentRow[];

  const [{ data: parts }, { data: allocs }] = await Promise.all([
    itemRows.length
      ? supabase.from("item_participants").select("*").in("item_id", itemRows.map((i) => i.id))
      : Promise.resolve({ data: [] }),
    adjRows.length
      ? supabase.from("adjustment_allocations").select("*").in("adjustment_id", adjRows.map((a) => a.id))
      : Promise.resolve({ data: [] }),
  ]);
  const partRows = (parts ?? []) as ItemParticipantRow[];
  const allocRows = (allocs ?? []) as AdjustmentAllocationRow[];

  return {
    items: itemRows.map((i) => ({
      ...i,
      quantity: Number(i.quantity),
      unit_price: Number(i.unit_price),
      line_total: Number(i.line_total),
      participants: partRows
        .filter((p) => p.item_id === i.id)
        .map((p) => ({
          ...p,
          allocated_amount: Number(p.allocated_amount),
          share_weight: p.share_weight == null ? null : Number(p.share_weight),
          share_amount: p.share_amount == null ? null : Number(p.share_amount),
          quantity_share: p.quantity_share == null ? null : Number(p.quantity_share),
        })),
    })),
    adjustments: adjRows.map((a) => ({
      ...a,
      amount: Number(a.amount),
      allocations: allocRows
        .filter((x) => x.adjustment_id === a.id)
        .map((x) => ({ ...x, amount: Number(x.amount) })),
    })),
  };
}

function toDraftItem(row: TransactionDetail["items"][number]): DraftItem {
  const weights: Record<string, number> = {};
  const amounts: Record<string, number> = {};
  const quantities: Record<string, number> = {};
  let hasAmount = false;
  for (const p of row.participants) {
    if (p.share_weight != null) weights[p.user_id] = p.share_weight;
    if (p.share_amount != null) {
      amounts[p.user_id] = p.share_amount;
      hasAmount = true;
    }
    if (p.quantity_share != null) quantities[p.user_id] = p.quantity_share;
  }
  return {
    key: row.id.slice(0, 8),
    name: row.name,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    allocationMode: row.allocation_mode,
    customKind: hasAmount ? "amount" : "weight",
    participantIds: row.participants.map((p) => p.user_id),
    weights,
    amounts,
    quantities,
  };
}

export function draftFromDetail(tx: TransactionRow, detail: TransactionDetail): TransactionDraft {
  const items = detail.items.map(toDraftItem);
  const adjustments: DraftAdjustment[] = detail.adjustments.map((a) => ({
    key: a.id.slice(0, 8),
    type: a.type,
    label: a.label,
    amount: a.amount,
    method: a.allocation_method,
    customShares:
      a.allocation_method === "custom" ? Object.fromEntries(a.allocations.map((x) => [x.user_id, x.amount])) : {},
    percent: null,
  }));

  const simpleSource = tx.split_mode !== "by_item" ? items[0] : undefined;

  return {
    id: tx.id,
    eventId: tx.event_id,
    title: tx.title,
    location: tx.location ?? "",
    notes: tx.notes ?? "",
    payerUserId: tx.payer_user_id,
    paymentMethodId: tx.payment_method_id,
    splitMode: tx.split_mode,
    simple: simpleSource
      ? {
          amount: simpleSource.quantity * simpleSource.unitPrice,
          participantIds: simpleSource.participantIds,
          customKind: simpleSource.customKind,
          weights: simpleSource.weights,
          amounts: simpleSource.amounts,
        }
      : { amount: 0, participantIds: [], customKind: "weight", weights: {}, amounts: {} },
    items: tx.split_mode === "by_item" ? items : [emptyItem([])],
    adjustments,
  };
}
