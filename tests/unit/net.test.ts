import { describe, expect, it } from "vitest";
import { netPairs, type NettableLine } from "@/lib/calculations/settlements";

const A = "a-andi";
const B = "b-budi";
const C = "c-citra";

function line(debtor: string, payer: string, amount: number, extra: Partial<NettableLine> = {}): NettableLine {
  return { transactionId: `${payer}-tx`, payerUserId: payer, debtorUserId: debtor, amount, status: "unpaid", ...extra };
}

describe("bayar bersih (saling potong)", () => {
  it("contoh kasus: B → A 35.000 dan A → B 15.000 menjadi B → A 20.000", () => {
    const pairs = netPairs([line(B, A, 35_000), line(A, B, 15_000)]);
    expect(pairs).toEqual([{ fromUserId: B, toUserId: A, gross: 35_000, offset: 15_000, net: 20_000, even: false }]);
  });

  it("menjumlahkan beberapa transaksi per arah sebelum dipotong", () => {
    const pairs = netPairs([
      line(B, A, 20_000, { transactionId: "resto" }),
      line(B, A, 15_000, { transactionId: "parkir" }),
      line(A, B, 10_000, { transactionId: "kafe" }),
      line(A, B, 5_000, { transactionId: "es krim" }),
    ]);
    expect(pairs[0]).toMatchObject({ fromUserId: B, toUserId: A, gross: 35_000, offset: 15_000, net: 20_000 });
  });

  it("utang satu arah saja tidak perlu dipotong", () => {
    expect(netPairs([line(B, A, 35_000), line(C, A, 10_000)])).toEqual([]);
  });

  it("utang sama besar menjadi impas (net 0)", () => {
    const [p] = netPairs([line(B, A, 15_000), line(A, B, 15_000)]);
    expect(p).toMatchObject({ net: 0, even: true, gross: 15_000, offset: 15_000 });
  });

  it("hanya memakai tagihan yang masih terbuka dan belum masuk bayar bersih", () => {
    const pairs = netPairs([
      line(B, A, 35_000),
      line(A, B, 15_000, { status: "confirmed" }),
      line(A, B, 7_000, { status: "reported" }),
      line(A, B, 3_000, { netId: "net-1" }),
    ]);
    expect(pairs).toEqual([]);

    const withRejected = netPairs([line(B, A, 35_000), line(A, B, 15_000, { status: "rejected" })]);
    expect(withRejected[0]?.net).toBe(20_000);
  });

  it("setiap pasangan dihitung terpisah", () => {
    const pairs = netPairs([line(B, A, 35_000), line(A, B, 15_000), line(C, B, 8_000), line(B, C, 12_000)]);
    expect(pairs).toHaveLength(2);
    expect(pairs).toContainEqual(expect.objectContaining({ fromUserId: B, toUserId: A, net: 20_000 }));
    expect(pairs).toContainEqual(expect.objectContaining({ fromUserId: B, toUserId: C, net: 4_000 }));
  });
});
