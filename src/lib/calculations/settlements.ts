/**
 * Agregasi settlement lintas transaksi dalam satu kegiatan.
 * Setiap utang tetap mengarah ke pembayar transaksi asalnya (spesifikasi 8.6).
 * Sebagai tambahan, `netPairs` menghitung "bayar bersih": jika dua orang saling
 * berutang di satu kegiatan, utang yang lebih kecil dipotong dari yang lebih besar.
 */

export interface SettlementLine {
  transactionId: string;
  payerUserId: string;
  debtorUserId: string;
  amount: number;
}

export interface PayerGroup<T extends SettlementLine = SettlementLine> {
  payerUserId: string;
  total: number;
  lines: T[];
}

export function groupByPayer<T extends SettlementLine>(lines: T[]): PayerGroup<T>[] {
  const map = new Map<string, PayerGroup<T>>();
  for (const line of lines) {
    if (line.payerUserId === line.debtorUserId) continue;
    let group = map.get(line.payerUserId);
    if (!group) {
      group = { payerUserId: line.payerUserId, total: 0, lines: [] };
      map.set(line.payerUserId, group);
    }
    group.total += line.amount;
    group.lines.push(line);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

/** Total utang per debitur, dirinci per penerima. */
export function debtsOf<T extends SettlementLine>(lines: T[], debtorUserId: string): PayerGroup<T>[] {
  return groupByPayer(lines.filter((l) => l.debtorUserId === debtorUserId));
}

export interface NettableLine extends SettlementLine {
  status: "unpaid" | "reported" | "confirmed" | "rejected";
  netId?: string | null;
}

export interface NetPair {
  /** Pihak yang utangnya lebih besar: transfer selisihnya. */
  fromUserId: string;
  /** Pihak yang menerima selisih. */
  toUserId: string;
  /** Total utang from → to yang masih terbuka. */
  gross: number;
  /** Total utang to → from yang dipotong. */
  offset: number;
  /** Selisih yang benar-benar ditransfer (bisa 0 jika impas). */
  net: number;
  /** Utang kedua arah sama besar: siapa pun boleh melapor. */
  even: boolean;
}

const isOpen = (l: NettableLine) => (l.status === "unpaid" || l.status === "rejected") && !l.netId;

/**
 * Pasangan yang saling berutang (kedua arah masih terbuka) beserta selisihnya.
 * Contoh: B → A Rp35.000 dan A → B Rp15.000 menghasilkan B → A Rp20.000.
 */
export function netPairs(lines: NettableLine[]): NetPair[] {
  const owed = new Map<string, number>(); // "debtor|payer" → total
  for (const l of lines) {
    if (!isOpen(l) || l.payerUserId === l.debtorUserId) continue;
    const k = `${l.debtorUserId}|${l.payerUserId}`;
    owed.set(k, (owed.get(k) ?? 0) + l.amount);
  }

  const pairs: NetPair[] = [];
  const seen = new Set<string>();
  for (const key of owed.keys()) {
    const [x, y] = key.split("|");
    const pairKey = x < y ? `${x}|${y}` : `${y}|${x}`;
    if (seen.has(pairKey)) continue;
    seen.add(pairKey);

    const xToY = owed.get(`${x}|${y}`) ?? 0;
    const yToX = owed.get(`${y}|${x}`) ?? 0;
    if (xToY === 0 || yToX === 0) continue;

    const xPays = xToY > yToX || (xToY === yToX && x < y);
    const [fromUserId, toUserId, gross, offset] = xPays ? [x, y, xToY, yToX] : [y, x, yToX, xToY];
    pairs.push({ fromUserId, toUserId, gross, offset, net: gross - offset, even: gross === offset });
  }
  return pairs.sort((a, b) => b.offset - a.offset || a.fromUserId.localeCompare(b.fromUserId));
}
