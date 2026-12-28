/**
 * Integer rupiah allocation helpers.
 *
 * Semua nominal uang adalah bilangan bulat rupiah. Pembagian memakai metode
 * "largest remainder" dengan BigInt agar tidak ada error floating point dan
 * jumlah hasil selalu sama persis dengan total.
 */

export type WeightedKey = { key: string; weight: number };

/** Skala untuk mengubah bobot desimal (mis. 1.5 atau 33.3) menjadi integer. */
const WEIGHT_SCALE = 10_000;

function toScaledWeight(weight: number): bigint {
  if (!Number.isFinite(weight) || weight < 0) {
    throw new AllocationError("Bobot pembagian harus angka positif.");
  }
  return BigInt(Math.round(weight * WEIGHT_SCALE));
}

export class AllocationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AllocationError";
  }
}

/** Urutan stabil: berdasarkan key (user_id) secara leksikografis. */
export function stableSort<T extends { key: string }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * Membagi `total` (integer >= 0) ke beberapa key sesuai bobot.
 * Sisa rupiah dibagikan satu per satu ke key dengan sisa pecahan terbesar;
 * jika seri, urutan stabil berdasarkan key. Hasil selalu berjumlah `total`.
 */
export function allocateByWeights(total: number, entries: WeightedKey[]): Map<string, number> {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new AllocationError("Total yang dibagi harus bilangan bulat rupiah >= 0.");
  }
  const result = new Map<string, number>();
  if (entries.length === 0) {
    if (total === 0) return result;
    throw new AllocationError("Tidak ada peserta untuk menerima pembagian.");
  }

  const keys = new Set<string>();
  for (const e of entries) {
    if (keys.has(e.key)) throw new AllocationError("Peserta pembagian tidak boleh duplikat.");
    keys.add(e.key);
  }

  const sorted = stableSort(entries).map((e) => ({ key: e.key, w: toScaledWeight(e.weight) }));
  const weightSum = sorted.reduce((s, e) => s + e.w, 0n);

  if (weightSum === 0n) {
    if (total === 0) {
      for (const e of sorted) result.set(e.key, 0);
      return result;
    }
    throw new AllocationError("Jumlah bobot pembagian tidak boleh nol.");
  }

  const bigTotal = BigInt(total);
  let distributed = 0n;
  const parts = sorted.map((e, index) => {
    const numerator = bigTotal * e.w;
    const base = numerator / weightSum;
    const remainder = numerator % weightSum;
    distributed += base;
    return { key: e.key, base, remainder, index };
  });

  let leftover = bigTotal - distributed;
  const byRemainder = [...parts].sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    return a.index - b.index;
  });

  for (const p of byRemainder) {
    if (leftover === 0n) break;
    // Jangan beri sisa kepada peserta berbobot nol.
    if (sorted[p.index].w === 0n) continue;
    p.base += 1n;
    leftover -= 1n;
  }

  for (const p of parts) result.set(p.key, Number(p.base));
  return result;
}

/** Bagi rata: setiap key berbobot 1. */
export function allocateEqually(total: number, keys: string[]): Map<string, number> {
  return allocateByWeights(
    total,
    keys.map((key) => ({ key, weight: 1 })),
  );
}

export function sumValues(map: Map<string, number>): number {
  let s = 0;
  for (const v of map.values()) s += v;
  return s;
}
