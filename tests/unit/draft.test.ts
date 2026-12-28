import { describe, expect, it } from "vitest";
import { calculateTransaction } from "@/lib/calculations/split";
import {
  emptyItem,
  resolvePercentages,
  toCalculationInput,
  toRpcPayload,
  type TransactionDraft,
} from "@/lib/transactions/draft";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

function base(overrides: Partial<TransactionDraft> = {}): TransactionDraft {
  return {
    eventId: "00000000-0000-4000-8000-0000000000e1",
    title: "Makan",
    location: "",
    notes: "",
    payerUserId: A,
    paymentMethodId: null,
    splitMode: "by_item",
    simple: { amount: 0, participantIds: [], customKind: "weight", weights: {}, amounts: {} },
    items: [
      { ...emptyItem([A]), name: "Steak", unitPrice: 150_000 },
      { ...emptyItem([B]), name: "Pasta", unitPrice: 50_000 },
    ],
    adjustments: [],
    ...overrides,
  };
}

describe("model draf transaksi", () => {
  it("service 5% dari subtotal, pajak 10% dari subtotal + service", () => {
    const d = resolvePercentages(
      base({
        adjustments: [
          { key: "t", type: "tax", label: "PB1", amount: 0, method: "proportional", customShares: {}, percent: 10 },
          { key: "s", type: "service", label: "Service", amount: 0, method: "proportional", customShares: {}, percent: 5 },
        ],
      }),
    );
    expect(d.adjustments.find((a) => a.key === "s")?.amount).toBe(10_000);
    expect(d.adjustments.find((a) => a.key === "t")?.amount).toBe(21_000);
    const r = calculateTransaction(toCalculationInput(d));
    expect(r.totalAmount).toBe(231_000);
  });

  it("mode bagi rata menjadi satu item 'Total tagihan'", () => {
    const d = base({
      splitMode: "equal",
      simple: { amount: 100_000, participantIds: [A, B], customKind: "weight", weights: {}, amounts: {} },
    });
    const input = toCalculationInput(d);
    expect(input.items).toHaveLength(1);
    expect(input.items[0].unitPrice).toBe(100_000);
    const r = calculateTransaction(input);
    expect(r.shares.map((s) => s.totalOwed)).toEqual([50_000, 50_000]);
  });

  it("payload RPC membawa alokasi yang jumlahnya sama dengan total item", () => {
    const d = base({
      items: [{ ...emptyItem([A, B]), name: "Pizza", unitPrice: 100_001 }],
      adjustments: [{ key: "x", type: "extra", label: "Parkir", amount: 5_000, method: "equal", customShares: {} }],
    });
    const r = calculateTransaction(toCalculationInput(d));
    const p = toRpcPayload(d, r, "finalized");
    const itemSum = p.items[0].participants.reduce((s, x) => s + x.allocated_amount, 0);
    expect(itemSum).toBe(100_001);
    const adjSum = p.adjustments[0].allocations.reduce((s, x) => s + x.amount, 0);
    expect(adjSum).toBe(5_000);
    expect(p.status).toBe("finalized");
  });
});
