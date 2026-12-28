import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type {
  EventRow,
  Group,
  GroupRole,
  NetSettlementRow,
  PaymentMethod,
  Profile,
  SettlementRow,
  TransactionRow,
} from "@/types/db";

export interface MemberWithProfile {
  user_id: string;
  role: GroupRole;
  joined_at: string;
  profile: Profile;
}

export interface GroupSummary extends Group {
  role: GroupRole;
  member_count: number;
}

/** Ubah error PostgREST menjadi Error biasa agar pesannya terbaca di halaman error. */
function dbError(err: { message: string; code?: string }): Error {
  const hint =
    err.code === "42501"
      ? " — hak akses database belum lengkap. Jalankan migration 20261228000100_grants.sql di Supabase SQL Editor."
      : "";
  return new Error(`[${err.code ?? "DB"}] ${err.message}${hint}`);
}

function fallbackProfile(id: string): Profile {
  return { id, display_name: "Anggota", avatar_url: null };
}

export const getMyGroups = cache(async (userId: string): Promise<GroupSummary[]> => {
  const supabase = await createClient();
  const { data: memberships, error } = await supabase
    .from("group_members")
    .select("group_id, role")
    .eq("user_id", userId);
  if (error) throw dbError(error);
  const rows = (memberships ?? []) as { group_id: string; role: GroupRole }[];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.group_id);
  const [{ data: groups, error: gErr }, { data: members, error: mErr }] = await Promise.all([
    supabase.from("groups").select("*").in("id", ids).order("created_at", { ascending: false }),
    supabase.from("group_members").select("group_id").in("group_id", ids),
  ]);
  if (gErr) throw dbError(gErr);
  if (mErr) throw dbError(mErr);

  const counts = new Map<string, number>();
  for (const m of (members ?? []) as { group_id: string }[]) {
    counts.set(m.group_id, (counts.get(m.group_id) ?? 0) + 1);
  }
  const roles = new Map(rows.map((r) => [r.group_id, r.role]));
  return ((groups ?? []) as Group[]).map((g) => ({
    ...g,
    role: roles.get(g.id) ?? "member",
    member_count: counts.get(g.id) ?? 1,
  }));
});

export const getGroup = cache(async (groupId: string): Promise<Group | null> => {
  const supabase = await createClient();
  const { data } = await supabase.from("groups").select("*").eq("id", groupId).maybeSingle();
  return (data as Group | null) ?? null;
});

export const getGroupMembers = cache(async (groupId: string): Promise<MemberWithProfile[]> => {
  const supabase = await createClient();
  const { data: members, error } = await supabase
    .from("group_members")
    .select("user_id, role, joined_at")
    .eq("group_id", groupId)
    .order("joined_at", { ascending: true });
  if (error) throw dbError(error);
  const rows = (members ?? []) as { user_id: string; role: GroupRole; joined_at: string }[];
  const profiles = await getProfiles(rows.map((r) => r.user_id));
  return rows.map((r) => ({ ...r, profile: profiles.get(r.user_id) ?? fallbackProfile(r.user_id) }));
});

export async function getProfiles(ids: string[]): Promise<Map<string, Profile>> {
  const unique = [...new Set(ids)].filter(Boolean);
  const map = new Map<string, Profile>();
  if (unique.length === 0) return map;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, display_name, avatar_url").in("id", unique);
  for (const p of (data ?? []) as Profile[]) map.set(p.id, p);
  for (const id of unique) if (!map.has(id)) map.set(id, fallbackProfile(id));
  return map;
}

export const getEvent = cache(async (eventId: string): Promise<EventRow | null> => {
  const supabase = await createClient();
  const { data } = await supabase.from("events").select("*").eq("id", eventId).maybeSingle();
  return (data as EventRow | null) ?? null;
});

export interface EventSummary extends EventRow {
  group_name: string;
  transaction_count: number;
  total_amount: number;
}

export async function getEventsForGroups(groupIds: string[], limit?: number): Promise<EventSummary[]> {
  if (groupIds.length === 0) return [];
  const supabase = await createClient();
  let query = supabase
    .from("events")
    .select("*")
    .in("group_id", groupIds)
    .order("event_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (limit) query = query.limit(limit);
  const { data: events, error } = await query;
  if (error) throw dbError(error);
  const rows = (events ?? []) as EventRow[];
  if (rows.length === 0) return [];

  const [{ data: txs }, { data: groups }] = await Promise.all([
    supabase.from("transactions").select("event_id, total_amount").in("event_id", rows.map((e) => e.id)),
    supabase.from("groups").select("id, name").in("id", [...new Set(rows.map((e) => e.group_id))]),
  ]);
  const totals = new Map<string, { count: number; total: number }>();
  for (const t of (txs ?? []) as { event_id: string; total_amount: number }[]) {
    const cur = totals.get(t.event_id) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total += Number(t.total_amount);
    totals.set(t.event_id, cur);
  }
  const groupNames = new Map(((groups ?? []) as { id: string; name: string }[]).map((g) => [g.id, g.name]));
  return rows.map((e) => ({
    ...e,
    group_name: groupNames.get(e.group_id) ?? "",
    transaction_count: totals.get(e.id)?.count ?? 0,
    total_amount: totals.get(e.id)?.total ?? 0,
  }));
}

export async function getEventTransactions(eventId: string): Promise<TransactionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("event_id", eventId)
    .order("created_at", { ascending: true });
  if (error) throw dbError(error);
  return (data ?? []) as TransactionRow[];
}

export const getTransaction = cache(async (transactionId: string): Promise<TransactionRow | null> => {
  const supabase = await createClient();
  const { data } = await supabase.from("transactions").select("*").eq("id", transactionId).maybeSingle();
  return (data as TransactionRow | null) ?? null;
});

export async function getSettlementsForTransactions(transactionIds: string[]): Promise<SettlementRow[]> {
  if (transactionIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settlements")
    .select("*")
    .in("transaction_id", transactionIds)
    .order("created_at", { ascending: true });
  if (error) throw dbError(error);
  return (data ?? []) as SettlementRow[];
}

/** Riwayat bayar bersih (saling potong) dalam satu kegiatan, terbaru dulu. */
export async function getNetSettlements(eventId: string): Promise<NetSettlementRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("net_settlements")
    .select("*")
    .eq("event_id", eventId)
    .order("created_at", { ascending: false });
  if (error) throw dbError(error);
  return ((data ?? []) as NetSettlementRow[]).map((n) => ({
    ...n,
    gross_amount: Number(n.gross_amount),
    offset_amount: Number(n.offset_amount),
    net_amount: Number(n.net_amount),
  }));
}

export interface SettlementWithContext extends SettlementRow {
  transaction_title: string;
  event_id: string;
  event_title: string;
  payment_method_id: string | null;
}

/** Semua settlement yang melibatkan pengguna (sebagai pengirim atau penerima). */
export async function getMySettlements(userId: string): Promise<SettlementWithContext[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settlements")
    .select("*")
    .or(`debtor_user_id.eq.${userId},payer_user_id.eq.${userId}`)
    .order("created_at", { ascending: false });
  if (error) throw dbError(error);
  const rows = (data ?? []) as SettlementRow[];
  if (rows.length === 0) return [];

  const { data: txs } = await supabase
    .from("transactions")
    .select("id, title, event_id, payment_method_id")
    .in("id", [...new Set(rows.map((r) => r.transaction_id))]);
  const txMap = new Map(
    ((txs ?? []) as { id: string; title: string; event_id: string; payment_method_id: string | null }[]).map((t) => [
      t.id,
      t,
    ]),
  );
  const { data: events } = await supabase
    .from("events")
    .select("id, title")
    .in("id", [...new Set([...txMap.values()].map((t) => t.event_id))]);
  const eventMap = new Map(((events ?? []) as { id: string; title: string }[]).map((e) => [e.id, e.title]));

  return rows.map((r) => {
    const tx = txMap.get(r.transaction_id);
    return {
      ...r,
      transaction_title: tx?.title ?? "Transaksi",
      event_id: tx?.event_id ?? "",
      event_title: tx ? (eventMap.get(tx.event_id) ?? "") : "",
      payment_method_id: tx?.payment_method_id ?? null,
    };
  });
}

/** Jumlah laporan transfer yang menunggu konfirmasi pengguna (sebagai penerima). */
export async function getPendingConfirmationCount(userId: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("settlements")
    .select("id", { count: "exact", head: true })
    .eq("payer_user_id", userId)
    .eq("status", "reported");
  return count ?? 0;
}

export async function getPaymentMethodsForUsers(userIds: string[]): Promise<PaymentMethod[]> {
  const unique = [...new Set(userIds)].filter(Boolean);
  if (unique.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payment_methods")
    .select("*")
    .in("user_id", unique)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw dbError(error);
  return (data ?? []) as PaymentMethod[];
}

export async function getPaymentMethodsByIds(ids: string[]): Promise<Map<string, PaymentMethod>> {
  const unique = [...new Set(ids)].filter(Boolean);
  const map = new Map<string, PaymentMethod>();
  if (unique.length === 0) return map;
  const supabase = await createClient();
  const { data } = await supabase.from("payment_methods").select("*").in("id", unique);
  for (const m of (data ?? []) as PaymentMethod[]) map.set(m.id, m);
  return map;
}

/** Signed URL (berlaku 1 jam) untuk gambar QRIS di bucket privat. */
export async function getQrisUrls(paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths)].filter(Boolean);
  const map = new Map<string, string>();
  if (unique.length === 0) return map;
  const supabase = await createClient();
  const { data } = await supabase.storage.from("qris").createSignedUrls(unique, 60 * 60);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) map.set(item.path, item.signedUrl);
  }
  return map;
}
