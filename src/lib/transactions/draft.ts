/**
 * Model draf transaksi: bentuk state form di UI, sekaligus payload yang
 * dikirim ke server action. Konversi ke input mesin kalkulasi dan ke payload
 * RPC `save_transaction` ada di sini supaya preview di browser dan hasil
 * server selalu memakai logika yang sama.
 */
import {
  CALCULATION_VERSION,
  percentOf,
  type AdjustmentInput,
  type AdjustmentMethod,
  type AdjustmentType,
  type AllocationMode,
  type CalculationResult,
  type ItemInput,
  type SplitMode,
  type TransactionInput,
} from "@/lib/calculations/split";

export type CustomKind = "weight" | "amount";

export interface DraftItem {
  key: string;
  name: string;
  quantity: number;
  unitPrice: number;
  allocationMode: AllocationMode;
  /** Untuk mode custom: pakai bobot/persen atau nominal manual. */
  customKind: CustomKind;
  participantIds: string[];
  weights: Record<string, number>;
  amounts: Record<string, number>;
  quantities: Record<string, number>;
}

export interface DraftAdjustment {
  key: string;
  type: AdjustmentType;
  label: string;
  amount: number;
  method: AdjustmentMethod;
  customShares: Record<string, number>;
  /** Hanya UI: jika diisi, nominal dihitung dari persen (lihat resolvePercentages). */
  percent?: number | null;
}

export interface DraftSimple {
  /** Total tagihan untuk mode split rata / porsi manual. */
  amount: number;
  participantIds: string[];
  customKind: CustomKind;
  weights: Record<string, number>;
  amounts: Record<string, number>;
}

export interface TransactionDraft {
  id?: string;
  eventId: string;
  title: string;
  location: string;
  notes: string;
  payerUserId: string;
  paymentMethodId: string | null;
  splitMode: SplitMode;
  simple: DraftSimple;
  items: DraftItem[];
  adjustments: DraftAdjustment[];
}

export const SIMPLE_ITEM_NAME = "Total tagihan";

export function newKey(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyItem(participantIds: string[] = []): DraftItem {
  return {
    key: newKey(),
    name: "",
    quantity: 1,
    unitPrice: 0,
    allocationMode: "equal",
    customKind: "weight",
    participantIds,
    weights: {},
    amounts: {},
    quantities: {},
  };
}

function itemToInput(item: DraftItem): ItemInput {
  const participants = item.participantIds.map((userId) => {
    if (item.allocationMode === "quantity") {
      return { userId, quantity: item.quantities[userId] ?? 0 };
    }
    if (item.allocationMode === "custom") {
      return item.customKind === "amount"
        ? { userId, amount: item.amounts[userId] ?? 0 }
        : { userId, weight: item.weights[userId] ?? 1 };
    }
    return { userId };
  });
  return {
    key: item.key,
    name: item.name.trim() || "Item tanpa nama",
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    allocationMode: item.allocationMode,
    participants,
  };
}

/** Item efektif yang dihitung, sesuai mode split. */
export function effectiveItems(draft: TransactionDraft): DraftItem[] {
  if (draft.splitMode === "by_item") return draft.items;
  const s = draft.simple;
  return [
    {
      key: "simple",
      name: SIMPLE_ITEM_NAME,
      quantity: 1,
      unitPrice: s.amount,
      allocationMode: draft.splitMode === "custom" ? "custom" : "equal",
      customKind: s.customKind,
      participantIds: s.participantIds,
      weights: s.weights,
      amounts: s.amounts,
      quantities: {},
    },
  ];
}

export function itemsSubtotal(draft: TransactionDraft): number {
  return effectiveItems(draft).reduce((s, i) => s + i.quantity * i.unitPrice, 0);
}

/**
 * Ubah penyesuaian berbasis persen menjadi nominal rupiah.
 * Service & diskon dihitung dari subtotal item; pajak dari subtotal + service
 * (umumnya PB1 dikenakan setelah service charge).
 */
export function resolvePercentages(draft: TransactionDraft): TransactionDraft {
  if (!draft.adjustments.some((a) => a.percent != null)) return draft;
  const subtotal = itemsSubtotal(draft);
  const resolveFor = (a: DraftAdjustment, base: number): DraftAdjustment =>
    a.percent != null ? { ...a, amount: percentOf(base, a.percent) } : a;

  const withService = draft.adjustments.map((a) => (a.type === "service" ? resolveFor(a, subtotal) : a));
  const serviceTotal = withService.filter((a) => a.type === "service").reduce((s, a) => s + a.amount, 0);
  const adjustments = withService.map((a) => {
    if (a.type === "tax") return resolveFor(a, subtotal + serviceTotal);
    if (a.type === "discount" || a.type === "extra") return resolveFor(a, subtotal);
    return a;
  });
  return { ...draft, adjustments };
}

export function toCalculationInput(draft: TransactionDraft): TransactionInput {
  const adjustments: AdjustmentInput[] = draft.adjustments
    .filter((a) => a.amount > 0)
    .map((a) => ({
      key: a.key,
      type: a.type,
      label: a.label.trim() || defaultAdjustmentLabel(a.type),
      amount: a.amount,
      method: a.method,
      customShares:
        a.method === "custom"
          ? Object.entries(a.customShares)
              .filter(([, amount]) => amount > 0)
              .map(([userId, amount]) => ({ userId, amount }))
          : undefined,
    }));
  return {
    payerUserId: draft.payerUserId,
    items: effectiveItems(draft).map(itemToInput),
    adjustments,
  };
}

export function defaultAdjustmentLabel(type: AdjustmentType): string {
  switch (type) {
    case "tax":
      return "Pajak";
    case "service":
      return "Service charge";
    case "discount":
      return "Diskon";
    default:
      return "Biaya tambahan";
  }
}

/** Payload untuk RPC `save_transaction`. */
export function toRpcPayload(
  draft: TransactionDraft,
  result: CalculationResult,
  status: "draft" | "finalized",
) {
  const input = toCalculationInput(draft);
  const itemResults = new Map(result.items.map((i) => [i.key, i]));
  const adjResults = new Map(result.adjustments.map((a) => [a.key, a]));

  return {
    id: draft.id ?? null,
    event_id: draft.eventId,
    title: draft.title.trim(),
    location: draft.location.trim() || null,
    notes: draft.notes.trim() || null,
    payer_user_id: draft.payerUserId,
    payment_method_id: draft.paymentMethodId,
    split_mode: draft.splitMode,
    status,
    calculation_version: CALCULATION_VERSION,
    items: input.items.map((item) => {
      const allocations = itemResults.get(item.key)?.allocations ?? {};
      return {
        name: item.name,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        allocation_mode: item.allocationMode,
        participants: item.participants.map((p) => ({
          user_id: p.userId,
          share_weight: p.weight ?? null,
          share_amount: p.amount ?? null,
          quantity_share: p.quantity ?? null,
          allocated_amount: allocations[p.userId] ?? 0,
        })),
      };
    }),
    adjustments: input.adjustments.map((adj) => {
      const allocations = adjResults.get(adj.key)?.allocations ?? {};
      return {
        type: adj.type,
        label: adj.label,
        amount: adj.amount,
        allocation_method: adj.method,
        allocations: Object.entries(allocations)
          .filter(([, amount]) => amount > 0)
          .map(([user_id, amount]) => ({ user_id, amount })),
      };
    }),
  };
}

export type RpcTransactionPayload = ReturnType<typeof toRpcPayload>;
