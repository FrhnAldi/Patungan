/**
 * Agregasi settlement lintas transaksi dalam satu kegiatan.
 * Tidak melakukan netting/offset: setiap utang tetap mengarah ke pembayar
 * transaksi asalnya (lihat spesifikasi bagian 8.6).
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
