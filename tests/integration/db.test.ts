/**
 * Uji migration SQL (skema, constraint, RLS, RPC) memakai PGlite —
 * PostgreSQL asli yang berjalan di WASM — dengan stub skema auth/storage.
 *
 * Menjalankan kasus spesifikasi yang butuh database:
 *  #13 pengguna di luar kelompok tidak dapat membaca transaksi
 *  #14 anggota tidak dapat mengubah settlement milik anggota lain
 *  #15 total member_shares = total_amount (di database)
 *  #16 perubahan transaksi final menghitung ulang shares & settlement secara atomik
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calculateTransaction } from "@/lib/calculations/split";
import { emptyItem, toCalculationInput, toRpcPayload, type TransactionDraft } from "@/lib/transactions/draft";

const ROOT = join(__dirname, "..", "..");
const A = "00000000-0000-4000-8000-00000000000a"; // Andi (owner, pembayar)
const B = "00000000-0000-4000-8000-00000000000b"; // Budi (anggota)
const C = "00000000-0000-4000-8000-00000000000c"; // Citra (anggota)
const X = "00000000-0000-4000-8000-0000000000ff"; // Xena (bukan anggota)

let db: PGlite;

async function as<T>(uid: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true);`);
    return fn(tx);
  });
}

async function scalar<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T> {
  const res = await tx.query<Record<string, T>>(sql, params);
  const row = res.rows[0];
  return row ? (Object.values(row)[0] as T) : (undefined as T);
}

function draft(eventId: string, overrides: Partial<TransactionDraft> = {}): TransactionDraft {
  return {
    eventId,
    title: "Makan di Resto",
    location: "Resto A",
    notes: "",
    payerUserId: A,
    paymentMethodId: null,
    splitMode: "by_item",
    simple: { amount: 0, participantIds: [], customKind: "weight", weights: {}, amounts: {} },
    items: [
      { ...emptyItem([A]), name: "Nasi goreng", unitPrice: 25_000 },
      { ...emptyItem([B]), name: "Mie ayam", unitPrice: 20_000 },
      { ...emptyItem([A, B, C]), name: "Pizza", unitPrice: 120_000 },
    ],
    adjustments: [
      { key: "tax", type: "tax", label: "PB1 10%", amount: 16_500, method: "proportional", customShares: {} },
    ],
    ...overrides,
  };
}

function payload(d: TransactionDraft, status: "draft" | "finalized") {
  const result = calculateTransaction(toCalculationInput(d));
  return { payload: toRpcPayload(d, result, status), result };
}

let groupId: string;
let eventId: string;
let txId: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync(join(ROOT, "tests/integration/supabase-stub.sql"), "utf8"));
  await db.exec(readFileSync(join(ROOT, "supabase/migrations/20261228000000_init.sql"), "utf8"));
  await db.exec(readFileSync(join(ROOT, "supabase/migrations/20261228000100_grants.sql"), "utf8"));
  await db.exec(readFileSync(join(ROOT, "supabase/migrations/20261229000000_net_settlements.sql"), "utf8"));
  // Di Supabase, hak storage sudah diatur platform; di stub perlu diberikan manual.
  await db.exec(`grant select, insert, update, delete on storage.objects to authenticated;`);
  for (const [id, name] of [
    [A, "Andi"],
    [B, "Budi"],
    [C, "Citra"],
    [X, "Xena"],
  ]) {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      id,
      `${name.toLowerCase()}@contoh.id`,
      JSON.stringify({ display_name: name }),
    ]);
  }
});

afterAll(async () => {
  await db?.close();
});

describe("skema & alur kelompok", () => {
  it("profil dibuat otomatis saat user mendaftar", async () => {
    const res = await db.query<{ display_name: string }>(`select display_name from public.profiles where id = $1`, [A]);
    expect(res.rows[0].display_name).toBe("Andi");
  });

  it("membuat kelompok, bergabung lewat kode, dan membuat kegiatan", async () => {
    groupId = await as(A, (tx) => scalar<string>(tx, `select public.create_group('Geng Kantor')`));
    const code = await as(A, (tx) => scalar<string>(tx, `select invite_code from public.groups where id = $1`, [groupId]));
    expect(code).toMatch(/^[0-9A-F]{10}$/);

    await as(B, (tx) => scalar(tx, `select public.join_group($1)`, [code.toLowerCase()]));
    await as(C, (tx) => scalar(tx, `select public.join_group($1)`, [code]));

    const count = await as(B, (tx) =>
      scalar<number>(tx, `select count(*)::int from public.group_members where group_id = $1`, [groupId]),
    );
    expect(count).toBe(3);

    eventId = await as(A, (tx) =>
      scalar<string>(
        tx,
        `insert into public.events (group_id, title, created_by) values ($1, 'Hangout Sabtu', $2) returning id`,
        [groupId, A],
      ),
    );
    expect(eventId).toBeTruthy();
  });

  it("orang luar tidak bisa membuat kegiatan di kelompok orang lain", async () => {
    await expect(
      as(X, (tx) =>
        tx.query(`insert into public.events (group_id, title, created_by) values ($1, 'Nyusup', $2)`, [groupId, X]),
      ),
    ).rejects.toThrow();
  });

  it("kode undangan salah ditolak", async () => {
    await expect(as(X, (tx) => tx.query(`select public.join_group('ZZZZZZZZZZ')`))).rejects.toThrow(/tidak valid/);
  });
});

describe("transaksi & kalkulasi", () => {
  it("menyimpan transaksi final secara atomik; total shares = total tagihan (#15)", async () => {
    const pm = await as(A, (tx) =>
      scalar<string>(
        tx,
        `insert into public.payment_methods (user_id, type, label, bank_name, account_name, account_number, is_default)
         values ($1, 'bank', 'BCA', 'BCA', 'Andi', '1234567890', true) returning id`,
        [A],
      ),
    );
    const d = draft(eventId, { paymentMethodId: pm });
    const { payload: p, result } = payload(d, "finalized");
    txId = await as(A, (tx) => scalar<string>(tx, `select public.save_transaction($1::jsonb)`, [JSON.stringify(p)]));

    const row = await as(A, async (tx) => {
      const r = await tx.query<{ total_amount: number; subtotal: number; tax_amount: number; status: string }>(
        `select total_amount::int, subtotal::int, tax_amount::int, status from public.transactions where id = $1`,
        [txId],
      );
      return r.rows[0];
    });
    expect(row).toEqual({ total_amount: 181_500, subtotal: 165_000, tax_amount: 16_500, status: "finalized" });
    expect(result.totalAmount).toBe(181_500);

    const sum = await as(A, (tx) =>
      scalar<number>(tx, `select sum(total_owed)::int from public.member_shares where transaction_id = $1`, [txId]),
    );
    expect(sum).toBe(181_500);

    const dbShares = await as(A, async (tx) =>
      (
        await tx.query<{ user_id: string; total_owed: number }>(
          `select user_id, total_owed::int from public.member_shares where transaction_id = $1 order by user_id`,
          [txId],
        )
      ).rows,
    );
    expect(dbShares).toEqual(result.shares.map((s) => ({ user_id: s.userId, total_owed: s.totalOwed })));
  });

  it("pembayar tidak berutang kepada dirinya sendiri (#11)", async () => {
    const rows = await as(A, async (tx) =>
      (
        await tx.query<{ debtor_user_id: string; amount: number }>(
          `select debtor_user_id, amount::int from public.settlements where transaction_id = $1 order by debtor_user_id`,
          [txId],
        )
      ).rows,
    );
    expect(rows.map((r) => r.debtor_user_id)).toEqual([B, C]);
    // Budi: mie 20.000 + pizza 40.000 = 60.000 + pajak 10% proporsional = 66.000
    // Citra: pizza 40.000 + pajak = 44.000
    expect(rows.map((r) => r.amount)).toEqual([66_000, 44_000]);
  });

  it("#13 pengguna di luar kelompok tidak dapat membaca transaksi, rekening, atau tagihan", async () => {
    const counts = await as(X, async (tx) => ({
      tx: await scalar<number>(tx, `select count(*)::int from public.transactions`),
      items: await scalar<number>(tx, `select count(*)::int from public.transaction_items`),
      shares: await scalar<number>(tx, `select count(*)::int from public.member_shares`),
      settlements: await scalar<number>(tx, `select count(*)::int from public.settlements`),
      methods: await scalar<number>(tx, `select count(*)::int from public.payment_methods`),
      profiles: await scalar<number>(tx, `select count(*)::int from public.profiles`),
      groups: await scalar<number>(tx, `select count(*)::int from public.groups`),
    }));
    expect(counts).toEqual({ tx: 0, items: 0, shares: 0, settlements: 0, methods: 0, profiles: 1, groups: 0 });

    // Anggota bisa membaca.
    const memberCount = await as(C, (tx) => scalar<number>(tx, `select count(*)::int from public.transactions`));
    expect(memberCount).toBe(1);
    const methodCount = await as(C, (tx) => scalar<number>(tx, `select count(*)::int from public.payment_methods`));
    expect(methodCount).toBe(1);
  });

  it("orang luar tidak dapat menulis transaksi ke kegiatan kelompok lain", async () => {
    const { payload: p } = payload(draft(eventId), "draft");
    await expect(
      as(X, (tx) => tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(p)])),
    ).rejects.toThrow(/bukan anggota/);
    // Insert langsung juga ditolak (tidak ada policy insert).
    await expect(
      as(B, (tx) =>
        tx.query(
          `insert into public.transactions (event_id, title, payer_user_id, split_mode, created_by) values ($1, 'x', $2, 'equal', $2)`,
          [eventId, B],
        ),
      ),
    ).rejects.toThrow();
  });

  it("peserta harus anggota kelompok; rekening harus milik pembayar", async () => {
    const outsider = draft(eventId, {
      items: [{ ...emptyItem([A, X]), name: "Kopi", unitPrice: 30_000 }],
      adjustments: [],
    });
    const { payload: p1 } = payload(outsider, "draft");
    await expect(
      as(A, (tx) => tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(p1)])),
    ).rejects.toThrow(/anggota kelompok/);

    const pmB = await as(B, (tx) =>
      scalar<string>(
        tx,
        `insert into public.payment_methods (user_id, type, label, bank_name, account_name, account_number)
         values ($1, 'bank', 'Mandiri', 'Mandiri', 'Budi', '9876543210') returning id`,
        [B],
      ),
    );
    const wrongMethod = draft(eventId, { paymentMethodId: pmB }); // pembayar A, rekening milik B
    const { payload: p2 } = payload(wrongMethod, "draft");
    await expect(
      as(A, (tx) => tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(p2)])),
    ).rejects.toThrow(/milik pembayar/);
  });

  it("alokasi palsu yang tidak sama dengan total item ditolak database", async () => {
    const { payload: p } = payload(draft(eventId), "draft");
    p.items[0].participants[0].allocated_amount = 1;
    await expect(
      as(A, (tx) => tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(p)])),
    ).rejects.toThrow(/tidak sama dengan total item/);
  });
});

describe("status pembayaran", () => {
  const settlementOf = (debtor: string) =>
    as(A, (tx) =>
      scalar<string>(tx, `select id from public.settlements where transaction_id = $1 and debtor_user_id = $2`, [
        txId,
        debtor,
      ]),
    );

  it("#14 anggota tidak dapat mengubah settlement milik anggota lain", async () => {
    const sB = await settlementOf(B);
    // Citra tidak boleh melaporkan tagihan Budi.
    await expect(as(C, (tx) => tx.query(`select public.report_settlement($1)`, [sB]))).rejects.toThrow(
      /Hanya pengirim/,
    );
    // Budi (debitur) tidak boleh mengonfirmasi tagihannya sendiri.
    await expect(as(B, (tx) => tx.query(`select public.confirm_settlement($1)`, [sB]))).rejects.toThrow(
      /Hanya penerima/,
    );
    // Update langsung tidak berpengaruh (tidak ada policy update).
    const updated = await as(B, async (tx) => {
      const r = await tx.query(`update public.settlements set status = 'confirmed' where id = $1`, [sB]);
      return r.affectedRows ?? 0;
    });
    expect(updated).toBe(0);
  });

  it("alur lapor → konfirmasi tercatat di audit log", async () => {
    const sB = await settlementOf(B);
    await as(B, (tx) => tx.query(`select public.report_settlement($1, 'Sudah via BCA')`, [sB]));
    await as(A, (tx) => tx.query(`select public.confirm_settlement($1)`, [sB]));
    const status = await as(B, (tx) => scalar<string>(tx, `select status from public.settlements where id = $1`, [sB]));
    expect(status).toBe("confirmed");
    const log = await as(B, async (tx) =>
      (
        await tx.query<{ new_status: string }>(
          `select new_status from public.settlement_events where settlement_id = $1 order by created_at, new_status`,
          [sB],
        )
      ).rows.map((r) => r.new_status),
    );
    expect(log).toEqual(expect.arrayContaining(["unpaid", "reported", "confirmed"]));
  });

  it("tolak laporan transfer", async () => {
    const sC = await settlementOf(C);
    await as(C, (tx) => tx.query(`select public.report_settlement($1)`, [sC]));
    await as(A, (tx) => tx.query(`select public.reject_settlement($1, 'Belum masuk')`, [sC]));
    const status = await as(C, (tx) => scalar<string>(tx, `select status from public.settlements where id = $1`, [sC]));
    expect(status).toBe("rejected");
  });

  it("anggota tidak bisa keluar kelompok selama masih ada tagihan", async () => {
    await expect(as(C, (tx) => tx.query(`select public.leave_group($1)`, [groupId]))).rejects.toThrow(/Selesaikan/);
  });
});

describe("#16 edit transaksi final", () => {
  it("menghitung ulang shares & settlement secara atomik dan mereset status yang nominalnya berubah", async () => {
    // Budi tidak lagi ikut pizza; Citra tetap. Mie ayam naik harga.
    const edited = draft(eventId, {
      id: txId,
      items: [
        { ...emptyItem([A]), name: "Nasi goreng", unitPrice: 25_000 },
        { ...emptyItem([B]), name: "Mie ayam", unitPrice: 22_000 },
        { ...emptyItem([A, C]), name: "Pizza", unitPrice: 120_000 },
      ],
    });
    const { payload: p, result } = payload(edited, "draft"); // status final tetap dipertahankan
    await as(A, (tx) => tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(p)]));

    const state = await as(A, async (tx) => ({
      status: await scalar<string>(tx, `select status from public.transactions where id = $1`, [txId]),
      total: await scalar<number>(tx, `select total_amount::int from public.transactions where id = $1`, [txId]),
      sum: await scalar<number>(tx, `select sum(total_owed)::int from public.member_shares where transaction_id = $1`, [
        txId,
      ]),
      settlements: (
        await tx.query<{ debtor_user_id: string; amount: number; status: string }>(
          `select debtor_user_id, amount::int, status from public.settlements where transaction_id = $1 order by debtor_user_id`,
          [txId],
        )
      ).rows,
    }));
    expect(state.status).toBe("finalized");
    expect(state.total).toBe(result.totalAmount);
    expect(state.sum).toBe(result.totalAmount);
    const expected = result.settlements.map((s) => s.amount);
    expect(state.settlements.map((s) => s.amount)).toEqual(expected);
    // Budi sebelumnya "confirmed" Rp66.000; kini nominal berubah → kembali "unpaid".
    expect(state.settlements.find((s) => s.debtor_user_id === B)?.status).toBe("unpaid");

    const audit = await as(B, (tx) =>
      scalar<number>(
        tx,
        `select count(*)::int from public.settlement_events
         where transaction_id = $1 and debtor_user_id = $2 and old_status = 'confirmed' and new_status = 'unpaid'`,
        [txId, B],
      ),
    );
    expect(audit).toBe(1);
  });

  it("edit yang gagal validasi tidak mengubah data apa pun (rollback)", async () => {
    const before = await as(A, (tx) =>
      scalar<number>(tx, `select sum(total_owed)::int from public.member_shares where transaction_id = $1`, [txId]),
    );
    const broken = draft(eventId, { id: txId });
    const { payload: p } = payload(broken, "finalized");
    p.adjustments[0].allocations[0].amount += 1; // alokasi pajak tidak cocok
    await expect(
      as(A, (tx) => tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(p)])),
    ).rejects.toThrow();
    const after = await as(A, (tx) =>
      scalar<number>(tx, `select sum(total_owed)::int from public.member_shares where transaction_id = $1`, [txId]),
    );
    expect(after).toBe(before);
  });

  it("hanya pembuat, pembayar, atau owner yang bisa mengedit/menghapus", async () => {
    const { payload: p } = payload(draft(eventId, { id: txId }), "finalized");
    await expect(
      as(C, (tx) => tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(p)])),
    ).rejects.toThrow(/Hanya pembuat/);
    await expect(as(C, (tx) => tx.query(`select public.delete_transaction($1)`, [txId]))).rejects.toThrow(
      /tidak berhak/,
    );
  });

  it("menghapus transaksi tetap meninggalkan jejak audit", async () => {
    await as(A, (tx) => tx.query(`select public.delete_transaction($1)`, [txId]));
    const remaining = await as(A, (tx) => scalar<number>(tx, `select count(*)::int from public.settlements`));
    expect(remaining).toBe(0);
    const deletedLogs = await as(B, (tx) =>
      scalar<number>(
        tx,
        `select count(*)::int from public.settlement_events where transaction_id = $1 and new_status = 'deleted'`,
        [txId],
      ),
    );
    expect(deletedLogs).toBeGreaterThan(0);
  });
});

describe("storage QRIS", () => {
  it("hanya pemilik yang boleh mengunggah ke foldernya; teman sekelompok boleh melihat; orang luar tidak", async () => {
    await as(A, (tx) =>
      tx.query(`insert into storage.objects (bucket_id, name, owner) values ('qris', $1, $2)`, [`${A}/qris.png`, A]),
    );
    await expect(
      as(B, (tx) =>
        tx.query(`insert into storage.objects (bucket_id, name, owner) values ('qris', $1, $2)`, [`${A}/palsu.png`, B]),
      ),
    ).rejects.toThrow();
    const seenByB = await as(B, (tx) => scalar<number>(tx, `select count(*)::int from storage.objects`));
    const seenByX = await as(X, (tx) => scalar<number>(tx, `select count(*)::int from storage.objects`));
    expect(seenByB).toBe(1);
    expect(seenByX).toBe(0);
  });
});

describe("bayar bersih (saling potong)", () => {
  let netEvent: string;
  let restoTx: string; // dibayar Andi; Budi berutang 35.000
  let cafeTx: string; // dibayar Budi; Andi berutang 15.000

  const one = (payer: string, debtor: string, price: number, title: string) =>
    draft(netEvent, {
      title,
      payerUserId: payer,
      items: [{ ...emptyItem([debtor]), name: title, unitPrice: price }],
      adjustments: [],
    });

  const statuses = (uid: string) =>
    as(uid, async (tx) =>
      (
        await tx.query<{ debtor_user_id: string; status: string; net_id: string | null }>(
          `select s.debtor_user_id, s.status, s.net_id from public.settlements s
           join public.transactions t on t.id = s.transaction_id
           where t.event_id = $1 order by s.debtor_user_id`,
          [netEvent],
        )
      ).rows,
    );

  beforeAll(async () => {
    netEvent = await as(A, (tx) =>
      scalar<string>(
        tx,
        `insert into public.events (group_id, title, created_by) values ($1, 'Resto lalu kafe', $2) returning id`,
        [groupId, A],
      ),
    );
    restoTx = await as(A, (tx) =>
      scalar<string>(tx, `select public.save_transaction($1::jsonb)`, [
        JSON.stringify(payload(one(A, B, 35_000, "Restoran X"), "finalized").payload),
      ]),
    );
    cafeTx = await as(B, (tx) =>
      scalar<string>(tx, `select public.save_transaction($1::jsonb)`, [
        JSON.stringify(payload(one(B, A, 15_000, "Cafe X"), "finalized").payload),
      ]),
    );
  });

  it("hanya pihak dengan utang lebih besar yang melapor; orang lain ditolak", async () => {
    await expect(
      as(A, (tx) => tx.query(`select public.report_net_settlement($1, $2)`, [netEvent, B])),
    ).rejects.toThrow(/lebih kecil/);
    await expect(
      as(C, (tx) => tx.query(`select public.report_net_settlement($1, $2)`, [netEvent, A])),
    ).rejects.toThrow(/Tidak ada tagihan/);
    await expect(
      as(X, (tx) => tx.query(`select public.report_net_settlement($1, $2)`, [netEvent, A])),
    ).rejects.toThrow(/tidak ditemukan/);
  });

  it("Budi bayar bersih 20.000; ditolak membuka kembali semua tagihan", async () => {
    const netId = await as(B, (tx) =>
      scalar<string>(tx, `select public.report_net_settlement($1, $2, 'via BCA')`, [netEvent, A]),
    );
    const net = await as(A, async (tx) =>
      (
        await tx.query<{ gross: number; off: number; net: number }>(
          `select gross_amount::int as gross, offset_amount::int as off, net_amount::int as net
           from public.net_settlements where id = $1`,
          [netId],
        )
      ).rows[0],
    );
    expect(net).toEqual({ gross: 35_000, off: 15_000, net: 20_000 });
    expect((await statuses(A)).map((r) => [r.status, r.net_id])).toEqual([
      ["reported", netId],
      ["reported", netId],
    ]);

    // Tagihan yang sedang dibayar bersih tidak bisa dikonfirmasi satu per satu.
    const sBA = await as(A, (tx) =>
      scalar<string>(tx, `select id from public.settlements where transaction_id = $1`, [restoTx]),
    );
    await expect(as(A, (tx) => tx.query(`select public.confirm_settlement($1)`, [sBA]))).rejects.toThrow(
      /bayar bersih/,
    );
    // Hanya penerima selisih (Andi) yang boleh mengonfirmasi.
    await expect(as(B, (tx) => tx.query(`select public.confirm_net_settlement($1)`, [netId]))).rejects.toThrow(
      /Hanya penerima/,
    );
    await expect(as(C, (tx) => tx.query(`select public.reject_net_settlement($1)`, [netId]))).rejects.toThrow(
      /Hanya penerima/,
    );

    await as(A, (tx) => tx.query(`select public.reject_net_settlement($1, 'Belum masuk')`, [netId]));
    const after = await statuses(A);
    expect(after.find((r) => r.debtor_user_id === B)).toMatchObject({ status: "rejected", net_id: null });
    expect(after.find((r) => r.debtor_user_id === A)).toMatchObject({ status: "unpaid", net_id: null });
  });

  it("dikonfirmasi: kedua tagihan (35.000 dan 15.000) lunas sekaligus, tercatat di audit", async () => {
    const netId = await as(B, (tx) => scalar<string>(tx, `select public.report_net_settlement($1, $2)`, [netEvent, A]));
    // Tidak boleh ada dua laporan menunggu untuk pasangan yang sama.
    await expect(
      as(B, (tx) => tx.query(`select public.report_net_settlement($1, $2)`, [netEvent, A])),
    ).rejects.toThrow(/Tidak ada tagihan/);

    const result = await as(A, (tx) => scalar<string>(tx, `select public.confirm_net_settlement($1)`, [netId]));
    expect(result).toBe("confirmed");
    expect((await statuses(B)).map((r) => r.status)).toEqual(["confirmed", "confirmed"]);

    const logs = await as(A, (tx) =>
      scalar<number>(
        tx,
        `select count(*)::int from public.settlement_events
         where transaction_id = any($1::uuid[]) and new_status = 'confirmed'`,
        [[restoTx, cafeTx]],
      ),
    );
    expect(logs).toBe(2);
  });

  it("transaksi berubah sebelum dikonfirmasi: bayar bersih dibatalkan, tagihan dibuka kembali", async () => {
    // Buka kembali kedua tagihan lalu laporkan bayar bersih baru.
    const ids = await as(A, async (tx) =>
      (
        await tx.query<{ id: string; payer_user_id: string }>(
          `select id, payer_user_id from public.settlements where transaction_id = any($1::uuid[])`,
          [[restoTx, cafeTx]],
        )
      ).rows,
    );
    for (const s of ids) {
      await as(s.payer_user_id, (tx) => tx.query(`select public.reopen_settlement($1)`, [s.id]));
    }
    const netId = await as(B, (tx) => scalar<string>(tx, `select public.report_net_settlement($1, $2)`, [netEvent, A]));

    // Andi mengubah harga resto menjadi 40.000.
    const edited = { ...one(A, B, 40_000, "Restoran X"), id: restoTx };
    await as(A, (tx) =>
      tx.query(`select public.save_transaction($1::jsonb)`, [JSON.stringify(payload(edited, "finalized").payload)]),
    );

    const result = await as(A, (tx) => scalar<string>(tx, `select public.confirm_net_settlement($1)`, [netId]));
    expect(result).toBe("cancelled");
    expect((await statuses(A)).map((r) => [r.status, r.net_id])).toEqual([
      ["unpaid", null],
      ["unpaid", null],
    ]);

    // Hitung ulang: sekarang Budi cukup transfer 25.000.
    const again = await as(B, (tx) => scalar<string>(tx, `select public.report_net_settlement($1, $2)`, [netEvent, A]));
    const net = await as(A, (tx) =>
      scalar<number>(tx, `select net_amount::int from public.net_settlements where id = $1`, [again]),
    );
    expect(net).toBe(25_000);
    // Pelapor boleh membatalkan sebelum dikonfirmasi.
    await as(B, (tx) => tx.query(`select public.cancel_net_settlement($1)`, [again]));
    expect((await statuses(B)).map((r) => r.status)).toEqual(["unpaid", "unpaid"]);
  });

  it("orang luar kelompok tidak bisa melihat bayar bersih", async () => {
    const seen = await as(X, (tx) => scalar<number>(tx, `select count(*)::int from public.net_settlements`));
    expect(seen).toBe(0);
    const seenByC = await as(C, (tx) => scalar<number>(tx, `select count(*)::int from public.net_settlements`));
    expect(seenByC).toBeGreaterThan(0);
  });
});
