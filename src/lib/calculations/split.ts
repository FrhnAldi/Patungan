/**
 * Mesin kalkulasi split bill.
 *
 * Fungsi murni: tidak bergantung pada UI maupun database. Dipakai di browser
 * untuk preview dan di server (server action) sebagai sumber kebenaran sebelum
 * hasil disimpan secara atomik lewat RPC `save_transaction`.
 *
 * Semua nominal adalah integer rupiah.
 */
import { AllocationError, allocateByWeights, allocateEqually, sumValues } from "./allocate";

export const CALCULATION_VERSION = 1;

export type SplitMode = "equal" | "by_item" | "custom";
export type AllocationMode = "equal" | "custom" | "quantity";
export type AdjustmentType = "tax" | "service" | "discount" | "extra";
export type AdjustmentMethod = "proportional" | "equal" | "custom";

export interface ItemParticipantInput {
  userId: string;
  /** Bobot untuk mode `custom` (mis. 2:1:1 atau 50:30:20). */
  weight?: number | null;
  /** Nominal manual untuk mode `custom`. Jika semua peserta mengisi, nominal ini dipakai. */
  amount?: number | null;
  /** Jumlah unit yang dikonsumsi untuk mode `quantity`. */
  quantity?: number | null;
}

export interface ItemInput {
  key: string;
  name: string;
  quantity: number;
  unitPrice: number;
  allocationMode: AllocationMode;
  participants: ItemParticipantInput[];
}

export interface AdjustmentInput {
  key: string;
  type: AdjustmentType;
  label: string;
  /** Selalu positif. Diskon dikurangkan otomatis. */
  amount: number;
  method: AdjustmentMethod;
  /** Hanya untuk method `custom`: nominal per anggota, jumlahnya harus = amount. */
  customShares?: { userId: string; amount: number }[];
}

export interface TransactionInput {
  payerUserId: string;
  items: ItemInput[];
  adjustments: AdjustmentInput[];
}

export interface MemberShareResult {
  userId: string;
  itemSubtotal: number;
  /** Bisa negatif jika diskon lebih besar dari biaya lain. */
  adjustmentTotal: number;
  totalOwed: number;
}

export interface SettlementResult {
  payerUserId: string;
  debtorUserId: string;
  amount: number;
}

export interface CalculationResult {
  subtotal: number;
  taxAmount: number;
  serviceAmount: number;
  discountAmount: number;
  extraAmount: number;
  totalAmount: number;
  items: { key: string; lineTotal: number; allocations: Record<string, number> }[];
  adjustments: { key: string; type: AdjustmentType; amount: number; allocations: Record<string, number> }[];
  shares: MemberShareResult[];
  settlements: SettlementResult[];
}

export class SplitValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SplitValidationError";
  }
}

function assertRupiah(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new SplitValidationError(`${label} harus bilangan bulat rupiah dan tidak negatif.`);
  }
}

function toRecord(map: Map<string, number>): Record<string, number> {
  const rec: Record<string, number> = {};
  for (const [k, v] of map) rec[k] = v;
  return rec;
}

/** Bandingkan dua angka desimal kecil (kuantitas) tanpa error floating point. */
function scaled(n: number): number {
  return Math.round(n * 10_000);
}

function allocateItem(item: ItemInput, lineTotal: number): Map<string, number> {
  const participants = item.participants;
  if (participants.length === 0) {
    if (lineTotal === 0) return new Map();
    throw new SplitValidationError(`Item "${item.name}" belum punya peserta.`);
  }

  const ids = new Set<string>();
  for (const p of participants) {
    if (ids.has(p.userId)) {
      throw new SplitValidationError(`Peserta item "${item.name}" tidak boleh duplikat.`);
    }
    ids.add(p.userId);
  }

  switch (item.allocationMode) {
    case "equal":
      return allocateEqually(
        lineTotal,
        participants.map((p) => p.userId),
      );

    case "custom": {
      const allManual = participants.every((p) => p.amount !== null && p.amount !== undefined);
      if (allManual) {
        const map = new Map<string, number>();
        let sum = 0;
        for (const p of participants) {
          const amount = p.amount as number;
          assertRupiah(amount, `Nominal manual pada item "${item.name}"`);
          map.set(p.userId, amount);
          sum += amount;
        }
        if (sum !== lineTotal) {
          throw new SplitValidationError(
            `Nominal manual item "${item.name}" berjumlah ${sum}, harus sama dengan ${lineTotal}.`,
          );
        }
        return map;
      }
      const entries = participants.map((p) => {
        const weight = p.weight ?? 1;
        if (!(weight >= 0)) {
          throw new SplitValidationError(`Bobot pada item "${item.name}" tidak boleh negatif.`);
        }
        return { key: p.userId, weight };
      });
      if (entries.every((e) => e.weight === 0) && lineTotal > 0) {
        throw new SplitValidationError(`Bobot item "${item.name}" tidak boleh semuanya nol.`);
      }
      return allocateByWeights(lineTotal, entries);
    }

    case "quantity": {
      let qtySum = 0;
      const entries = participants.map((p) => {
        const q = p.quantity ?? 0;
        if (!(q > 0)) {
          throw new SplitValidationError(
            `Jumlah porsi tiap peserta item "${item.name}" harus lebih dari 0.`,
          );
        }
        qtySum += scaled(q);
        return { key: p.userId, weight: q };
      });
      if (qtySum !== scaled(item.quantity)) {
        throw new SplitValidationError(
          `Total porsi item "${item.name}" (${qtySum / 10_000}) harus sama dengan kuantitas ${item.quantity}.`,
        );
      }
      return allocateByWeights(lineTotal, entries);
    }

    default:
      throw new SplitValidationError(`Mode alokasi item "${item.name}" tidak dikenal.`);
  }
}

function allocateAdjustment(
  adj: AdjustmentInput,
  itemSubtotals: Map<string, number>,
): Map<string, number> {
  const participants = [...itemSubtotals.keys()];
  if (adj.amount === 0) return new Map();

  switch (adj.method) {
    case "proportional": {
      if (participants.length === 0) {
        throw new SplitValidationError(`"${adj.label}" tidak bisa dialokasikan karena belum ada peserta.`);
      }
      const totalWeight = sumValues(itemSubtotals);
      // Jika semua item gratis, jatuhkan ke pembagian rata.
      if (totalWeight === 0) return allocateEqually(adj.amount, participants);
      return allocateByWeights(
        adj.amount,
        participants.map((key) => ({ key, weight: itemSubtotals.get(key) ?? 0 })),
      );
    }
    case "equal": {
      if (participants.length === 0) {
        throw new SplitValidationError(`"${adj.label}" tidak bisa dialokasikan karena belum ada peserta.`);
      }
      return allocateEqually(adj.amount, participants);
    }
    case "custom": {
      const shares = adj.customShares ?? [];
      const map = new Map<string, number>();
      let sum = 0;
      for (const s of shares) {
        assertRupiah(s.amount, `Nominal manual "${adj.label}"`);
        if (map.has(s.userId)) {
          throw new SplitValidationError(`Peserta "${adj.label}" tidak boleh duplikat.`);
        }
        map.set(s.userId, s.amount);
        sum += s.amount;
      }
      if (sum !== adj.amount) {
        throw new SplitValidationError(
          `Alokasi manual "${adj.label}" berjumlah ${sum}, harus sama dengan ${adj.amount}.`,
        );
      }
      return map;
    }
    default:
      throw new SplitValidationError(`Metode alokasi "${adj.label}" tidak dikenal.`);
  }
}

/**
 * Hitung pembagian satu transaksi. Melempar `SplitValidationError` jika input
 * tidak valid. Invarian: jumlah `shares[].totalOwed` === `totalAmount`.
 */
export function calculateTransaction(input: TransactionInput): CalculationResult {
  if (!input.payerUserId) throw new SplitValidationError("Pembayar wajib dipilih.");
  if (input.items.length === 0) throw new SplitValidationError("Tambahkan minimal satu item.");

  const itemSubtotals = new Map<string, number>();
  const itemResults: CalculationResult["items"] = [];
  let subtotal = 0;

  try {
    for (const item of input.items) {
      if (!item.name.trim()) throw new SplitValidationError("Nama item wajib diisi.");
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
        throw new SplitValidationError(`Kuantitas item "${item.name}" minimal 1.`);
      }
      assertRupiah(item.unitPrice, `Harga item "${item.name}"`);
      const lineTotal = item.quantity * item.unitPrice;
      if (!Number.isSafeInteger(lineTotal)) {
        throw new SplitValidationError(`Total item "${item.name}" terlalu besar.`);
      }
      const allocations = allocateItem(item, lineTotal);
      for (const [userId, amount] of allocations) {
        itemSubtotals.set(userId, (itemSubtotals.get(userId) ?? 0) + amount);
      }
      subtotal += lineTotal;
      itemResults.push({ key: item.key, lineTotal, allocations: toRecord(allocations) });
    }

    const adjustmentTotals = new Map<string, number>();
    const adjustmentResults: CalculationResult["adjustments"] = [];
    let taxAmount = 0;
    let serviceAmount = 0;
    let discountAmount = 0;
    let extraAmount = 0;

    for (const adj of input.adjustments) {
      assertRupiah(adj.amount, `Nominal "${adj.label || adj.type}"`);
      const allocations = allocateAdjustment(adj, itemSubtotals);
      const sign = adj.type === "discount" ? -1 : 1;
      for (const [userId, amount] of allocations) {
        adjustmentTotals.set(userId, (adjustmentTotals.get(userId) ?? 0) + sign * amount);
      }
      if (adj.type === "tax") taxAmount += adj.amount;
      else if (adj.type === "service") serviceAmount += adj.amount;
      else if (adj.type === "discount") discountAmount += adj.amount;
      else extraAmount += adj.amount;
      adjustmentResults.push({
        key: adj.key,
        type: adj.type,
        amount: adj.amount,
        allocations: toRecord(allocations),
      });
    }

    const totalAmount = subtotal + taxAmount + serviceAmount + extraAmount - discountAmount;
    if (totalAmount < 0) {
      throw new SplitValidationError("Diskon tidak boleh melebihi total tagihan.");
    }

    const userIds = new Set<string>([...itemSubtotals.keys(), ...adjustmentTotals.keys()]);
    const shares: MemberShareResult[] = [...userIds].sort().map((userId) => {
      const itemSubtotal = itemSubtotals.get(userId) ?? 0;
      const adjustmentTotal = adjustmentTotals.get(userId) ?? 0;
      return { userId, itemSubtotal, adjustmentTotal, totalOwed: itemSubtotal + adjustmentTotal };
    });

    for (const s of shares) {
      if (s.totalOwed < 0) {
        throw new SplitValidationError("Diskon membuat bagian salah satu anggota menjadi negatif.");
      }
    }

    const sharesSum = shares.reduce((s, x) => s + x.totalOwed, 0);
    if (sharesSum !== totalAmount) {
      // Seharusnya tidak pernah terjadi; jaga-jaga terhadap bug.
      throw new SplitValidationError("Total pembagian tidak sama dengan total tagihan.");
    }

    const settlements: SettlementResult[] = shares
      .filter((s) => s.userId !== input.payerUserId && s.totalOwed > 0)
      .map((s) => ({ payerUserId: input.payerUserId, debtorUserId: s.userId, amount: s.totalOwed }));

    return {
      subtotal,
      taxAmount,
      serviceAmount,
      discountAmount,
      extraAmount,
      totalAmount,
      items: itemResults,
      adjustments: adjustmentResults,
      shares,
      settlements,
    };
  } catch (err) {
    if (err instanceof AllocationError) throw new SplitValidationError(err.message);
    throw err;
  }
}

/**
 * Hitung persentase menjadi rupiah (dibulatkan ke rupiah terdekat).
 * Contoh: service 5% dari 200.000 = 10.000.
 */
export function percentOf(base: number, percent: number): number {
  if (!Number.isFinite(percent) || percent < 0) return 0;
  return Math.round((base * Math.round(percent * 1000)) / 100_000);
}
