import { describe, expect, it } from "vitest";
import { allocateByWeights, allocateEqually } from "@/lib/calculations/allocate";
import {
  calculateTransaction,
  percentOf,
  SplitValidationError,
  type ItemInput,
  type TransactionInput,
} from "@/lib/calculations/split";
import { debtsOf, groupByPayer } from "@/lib/calculations/settlements";

const ANDI = "a-andi";
const BUDI = "b-budi";
const CITRA = "c-citra";
const DEWI = "d-dewi";

function item(partial: Partial<ItemInput> & Pick<ItemInput, "name" | "unitPrice" | "participants">): ItemInput {
  return {
    key: partial.name,
    quantity: 1,
    allocationMode: "equal",
    ...partial,
  };
}

function sumShares(input: TransactionInput) {
  const r = calculateTransaction(input);
  return { r, sum: r.shares.reduce((s, x) => s + x.totalOwed, 0) };
}

describe("allocate", () => {
  it("bagi rata dengan sisa rupiah deterministik", () => {
    const m = allocateEqually(100, ["z", "a", "m"]);
    expect([...m.values()].reduce((a, b) => a + b, 0)).toBe(100);
    // urutan stabil berdasarkan key: a, m, z -> a dapat sisa pertama
    expect(m.get("a")).toBe(34);
    expect(m.get("m")).toBe(33);
    expect(m.get("z")).toBe(33);
  });

  it("bobot desimal tetap presisi", () => {
    const m = allocateByWeights(1_000, [
      { key: "a", weight: 1.5 },
      { key: "b", weight: 1 },
    ]);
    expect(m.get("a")).toBe(600);
    expect(m.get("b")).toBe(400);
  });

  it("nominal besar tidak kehilangan presisi", () => {
    const m = allocateEqually(9_000_000_000_001, ["a", "b", "c"]);
    expect([...m.values()].reduce((a, b) => a + b, 0)).toBe(9_000_000_000_001);
  });
});

describe("calculateTransaction — kasus wajib spesifikasi", () => {
  it("#1 split rata Rp100.000 untuk 3 orang total tepat Rp100.000", () => {
    const { r, sum } = sumShares({
      payerUserId: ANDI,
      items: [item({ name: "Total tagihan", unitPrice: 100_000, participants: [{ userId: ANDI }, { userId: BUDI }, { userId: CITRA }] })],
      adjustments: [],
    });
    expect(sum).toBe(100_000);
    expect(r.totalAmount).toBe(100_000);
    expect(r.shares.map((s) => s.totalOwed).sort()).toEqual([33_333, 33_333, 33_334]);
  });

  it("#2 satu item hanya dibebankan ke satu anggota", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [item({ name: "Nasi goreng", unitPrice: 25_000, participants: [{ userId: BUDI }] })],
      adjustments: [],
    });
    expect(r.shares).toEqual([{ userId: BUDI, itemSubtotal: 25_000, adjustmentTotal: 0, totalOwed: 25_000 }]);
  });

  it("#3 dua item berbeda dibebankan ke anggota berbeda (skenario B)", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({ name: "Nasi goreng A", unitPrice: 25_000, participants: [{ userId: ANDI }] }),
        item({ name: "Es teh", unitPrice: 5_000, participants: [{ userId: ANDI }] }),
        item({ name: "Mie ayam", unitPrice: 20_000, participants: [{ userId: BUDI }] }),
        item({ name: "Air mineral", unitPrice: 4_000, participants: [{ userId: BUDI }] }),
        item({ name: "Nasi goreng C", unitPrice: 25_000, participants: [{ userId: CITRA }] }),
      ],
      adjustments: [],
    });
    const byUser = Object.fromEntries(r.shares.map((s) => [s.userId, s.totalOwed]));
    expect(byUser).toEqual({ [ANDI]: 30_000, [BUDI]: 24_000, [CITRA]: 25_000 });
    expect(r.totalAmount).toBe(79_000);
  });

  it("#4 satu item dibagi rata ke beberapa anggota (skenario C)", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [item({ name: "Pizza", unitPrice: 120_000, participants: [{ userId: ANDI }, { userId: BUDI }, { userId: CITRA }] })],
      adjustments: [],
    });
    expect(r.shares.every((s) => s.totalOwed === 40_000)).toBe(true);
  });

  it("#5 pembagian bobot 2:1:1", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({
          name: "Pizza",
          unitPrice: 120_000,
          allocationMode: "custom",
          participants: [
            { userId: ANDI, weight: 2 },
            { userId: BUDI, weight: 1 },
            { userId: CITRA, weight: 1 },
          ],
        }),
      ],
      adjustments: [],
    });
    const byUser = Object.fromEntries(r.shares.map((s) => [s.userId, s.totalOwed]));
    expect(byUser).toEqual({ [ANDI]: 60_000, [BUDI]: 30_000, [CITRA]: 30_000 });
  });

  it("#5b porsi persentase 50:30:20 dan nominal manual", () => {
    const pct = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({
          name: "Pizza",
          unitPrice: 120_000,
          allocationMode: "custom",
          participants: [
            { userId: ANDI, weight: 50 },
            { userId: BUDI, weight: 30 },
            { userId: CITRA, weight: 20 },
          ],
        }),
      ],
      adjustments: [],
    });
    expect(pct.shares.map((s) => s.totalOwed)).toEqual([60_000, 36_000, 24_000]);

    const manual = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({
          name: "Pizza",
          unitPrice: 120_000,
          allocationMode: "custom",
          participants: [
            { userId: ANDI, amount: 70_000 },
            { userId: BUDI, amount: 50_000 },
          ],
        }),
      ],
      adjustments: [],
    });
    expect(manual.shares.map((s) => s.totalOwed)).toEqual([70_000, 50_000]);

    expect(() =>
      calculateTransaction({
        payerUserId: ANDI,
        items: [
          item({
            name: "Pizza",
            unitPrice: 120_000,
            allocationMode: "custom",
            participants: [
              { userId: ANDI, amount: 70_000 },
              { userId: BUDI, amount: 60_000 },
            ],
          }),
        ],
        adjustments: [],
      }),
    ).toThrow(SplitValidationError);
  });

  it("#6 kuantitas lebih dari satu dibagi sesuai jumlah yang dikonsumsi", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({
          name: "Sate (10 tusuk)",
          quantity: 10,
          unitPrice: 3_000,
          allocationMode: "quantity",
          participants: [
            { userId: ANDI, quantity: 5 },
            { userId: BUDI, quantity: 3 },
            { userId: CITRA, quantity: 2 },
          ],
        }),
      ],
      adjustments: [],
    });
    expect(r.shares.map((s) => s.totalOwed)).toEqual([15_000, 9_000, 6_000]);
  });

  it("#6b kuantitas yang tidak sama dengan jumlah unit ditolak", () => {
    expect(() =>
      calculateTransaction({
        payerUserId: ANDI,
        items: [
          item({
            name: "Sate",
            quantity: 10,
            unitPrice: 3_000,
            allocationMode: "quantity",
            participants: [
              { userId: ANDI, quantity: 5 },
              { userId: BUDI, quantity: 6 },
            ],
          }),
        ],
        adjustments: [],
      }),
    ).toThrow(/harus sama dengan kuantitas/);
  });

  it("#7 pajak dan service proporsional terhadap subtotal", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({ name: "A", unitPrice: 60_000, participants: [{ userId: ANDI }] }),
        item({ name: "B", unitPrice: 40_000, participants: [{ userId: BUDI }] }),
      ],
      adjustments: [
        { key: "svc", type: "service", label: "Service 5%", amount: 5_000, method: "proportional" },
        { key: "tax", type: "tax", label: "PB1 10%", amount: 10_500, method: "proportional" },
      ],
    });
    const byUser = Object.fromEntries(r.shares.map((s) => [s.userId, s]));
    expect(byUser[ANDI].adjustmentTotal).toBe(3_000 + 6_300);
    expect(byUser[BUDI].adjustmentTotal).toBe(2_000 + 4_200);
    expect(r.totalAmount).toBe(115_500);
    expect(r.shares.reduce((s, x) => s + x.totalOwed, 0)).toBe(115_500);
  });

  it("#8 diskon mengurangi bagian secara proporsional", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({ name: "A", unitPrice: 75_000, participants: [{ userId: ANDI }] }),
        item({ name: "B", unitPrice: 25_000, participants: [{ userId: BUDI }] }),
      ],
      adjustments: [{ key: "d", type: "discount", label: "Promo", amount: 20_000, method: "proportional" }],
    });
    const byUser = Object.fromEntries(r.shares.map((s) => [s.userId, s.totalOwed]));
    expect(byUser).toEqual({ [ANDI]: 60_000, [BUDI]: 20_000 });
    expect(r.totalAmount).toBe(80_000);
  });

  it("#8b diskon melebihi total ditolak", () => {
    expect(() =>
      calculateTransaction({
        payerUserId: ANDI,
        items: [item({ name: "A", unitPrice: 10_000, participants: [{ userId: ANDI }] })],
        adjustments: [{ key: "d", type: "discount", label: "Promo", amount: 20_000, method: "proportional" }],
      }),
    ).toThrow(SplitValidationError);
  });

  it("#9 biaya tambahan dengan alokasi manual", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [item({ name: "Makan", unitPrice: 90_000, participants: [{ userId: ANDI }, { userId: BUDI }, { userId: CITRA }] })],
      adjustments: [
        {
          key: "parkir",
          type: "extra",
          label: "Parkir & ongkir",
          amount: 15_000,
          method: "custom",
          customShares: [
            { userId: BUDI, amount: 10_000 },
            { userId: CITRA, amount: 5_000 },
          ],
        },
      ],
    });
    const byUser = Object.fromEntries(r.shares.map((s) => [s.userId, s.totalOwed]));
    expect(byUser).toEqual({ [ANDI]: 30_000, [BUDI]: 40_000, [CITRA]: 35_000 });

    expect(() =>
      calculateTransaction({
        payerUserId: ANDI,
        items: [item({ name: "Makan", unitPrice: 90_000, participants: [{ userId: ANDI }] })],
        adjustments: [
          { key: "x", type: "extra", label: "X", amount: 15_000, method: "custom", customShares: [{ userId: ANDI, amount: 1 }] },
        ],
      }),
    ).toThrow(/harus sama dengan/);
  });

  it("#9b biaya tambahan dibagi rata", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({ name: "A", unitPrice: 80_000, participants: [{ userId: ANDI }] }),
        item({ name: "B", unitPrice: 20_000, participants: [{ userId: BUDI }] }),
      ],
      adjustments: [{ key: "p", type: "extra", label: "Parkir", amount: 10_000, method: "equal" }],
    });
    expect(r.shares.map((s) => s.adjustmentTotal)).toEqual([5_000, 5_000]);
  });

  it("#10 dua transaksi dalam satu kegiatan memiliki dua pembayar berbeda (skenario D)", () => {
    const resto = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({ name: "Makan", unitPrice: 180_000, participants: [{ userId: ANDI }, { userId: BUDI }, { userId: CITRA }] }),
      ],
      adjustments: [],
    });
    const bowling = calculateTransaction({
      payerUserId: BUDI,
      items: [
        item({
          name: "Lane",
          unitPrice: 240_000,
          allocationMode: "custom",
          participants: [
            { userId: BUDI, weight: 2 },
            { userId: CITRA, weight: 1 },
            { userId: DEWI, weight: 1 },
          ],
        }),
      ],
      adjustments: [],
    });

    const lines = [
      ...resto.settlements.map((s) => ({ ...s, transactionId: "t-resto" })),
      ...bowling.settlements.map((s) => ({ ...s, transactionId: "t-bowling" })),
    ];

    expect(resto.settlements).toEqual([
      { payerUserId: ANDI, debtorUserId: BUDI, amount: 60_000 },
      { payerUserId: ANDI, debtorUserId: CITRA, amount: 60_000 },
    ]);
    expect(bowling.settlements).toEqual([
      { payerUserId: BUDI, debtorUserId: CITRA, amount: 60_000 },
      { payerUserId: BUDI, debtorUserId: DEWI, amount: 60_000 },
    ]);

    // Citra berutang ke dua pembayar berbeda — tidak digabung ke satu orang.
    const citra = debtsOf(lines, CITRA);
    expect(citra.map((g) => [g.payerUserId, g.total]).sort()).toEqual([
      [ANDI, 60_000],
      [BUDI, 60_000],
    ]);
    // Budi tetap berutang ke Andi walau Budi juga pembayar (tanpa netting).
    expect(debtsOf(lines, BUDI)).toHaveLength(1);
    expect(groupByPayer(lines)).toHaveLength(2);
  });

  it("#11 pembayar tidak berutang kepada dirinya sendiri", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [item({ name: "Makan", unitPrice: 90_000, participants: [{ userId: ANDI }, { userId: BUDI }] })],
      adjustments: [],
    });
    expect(r.shares.find((s) => s.userId === ANDI)?.totalOwed).toBe(45_000);
    expect(r.settlements.some((s) => s.debtorUserId === ANDI)).toBe(false);
    expect(r.settlements).toHaveLength(1);
  });

  it("#12 anggota yang bukan peserta item tidak mendapat beban item tersebut", () => {
    const r = calculateTransaction({
      payerUserId: ANDI,
      items: [
        item({ name: "Kopi", unitPrice: 30_000, participants: [{ userId: ANDI }, { userId: BUDI }] }),
        item({ name: "Roti", unitPrice: 12_000, participants: [{ userId: CITRA }] }),
      ],
      adjustments: [{ key: "t", type: "tax", label: "Pajak", amount: 4_200, method: "proportional" }],
    });
    const citra = r.shares.find((s) => s.userId === CITRA);
    expect(citra?.itemSubtotal).toBe(12_000);
    expect(r.shares.find((s) => s.userId === DEWI)).toBeUndefined();
    expect(r.items[0].allocations[CITRA]).toBeUndefined();
  });

  it("#15 total seluruh member_shares sama dengan total_amount (acak)", () => {
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    const people = [ANDI, BUDI, CITRA, DEWI];
    for (let run = 0; run < 300; run++) {
      const items: ItemInput[] = Array.from({ length: 1 + rand(6) }, (_, i) => {
        const count = 1 + rand(4);
        const parts = people.slice(0, count).map((userId) => ({ userId, weight: 1 + rand(3) }));
        return item({
          name: `Item ${i}`,
          quantity: 1 + rand(3),
          unitPrice: rand(99_999),
          allocationMode: rand(2) ? "equal" : "custom",
          participants: parts,
        });
      });
      const input: TransactionInput = {
        payerUserId: ANDI,
        items,
        adjustments: [
          { key: "t", type: "tax", label: "Pajak", amount: rand(10_001), method: "proportional" },
          { key: "s", type: "service", label: "Service", amount: rand(5_001), method: "equal" },
          { key: "d", type: "discount", label: "Diskon", amount: 0, method: "proportional" },
        ],
      };
      const { r, sum } = sumShares(input);
      expect(sum).toBe(r.totalAmount);
      for (const it of r.items) {
        expect(Object.values(it.allocations).reduce((a, b) => a + b, 0)).toBe(it.lineTotal);
      }
    }
  });
});

describe("validasi input", () => {
  it("menolak kuantitas nol dan harga negatif", () => {
    expect(() =>
      calculateTransaction({
        payerUserId: ANDI,
        items: [item({ name: "X", quantity: 0, unitPrice: 1_000, participants: [{ userId: ANDI }] })],
        adjustments: [],
      }),
    ).toThrow(/Kuantitas/);
    expect(() =>
      calculateTransaction({
        payerUserId: ANDI,
        items: [item({ name: "X", unitPrice: -1, participants: [{ userId: ANDI }] })],
        adjustments: [],
      }),
    ).toThrow(SplitValidationError);
  });

  it("menolak item berharga tanpa peserta", () => {
    expect(() =>
      calculateTransaction({
        payerUserId: ANDI,
        items: [item({ name: "X", unitPrice: 1_000, participants: [] })],
        adjustments: [],
      }),
    ).toThrow(/belum punya peserta/);
  });

  it("percentOf membulatkan ke rupiah terdekat", () => {
    expect(percentOf(200_000, 5)).toBe(10_000);
    expect(percentOf(105_000, 10)).toBe(10_500);
    expect(percentOf(33_333, 11)).toBe(3_667);
  });
});
