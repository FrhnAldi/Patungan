"use server";

import { revalidatePath } from "next/cache";
import { createClient, requireUser } from "@/lib/supabase/server";
import { bankMethodSchema, profileSchema, qrisMethodSchema, uuidSchema } from "@/lib/validations";

export type MethodState = { error?: string; ok?: boolean; message?: string } | null;

async function clearDefault(userId: string) {
  const supabase = await createClient();
  await supabase.from("payment_methods").update({ is_default: false }).eq("user_id", userId).eq("is_default", true);
}

async function hasAnyMethod(userId: string): Promise<boolean> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("payment_methods")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return (count ?? 0) > 0;
}

export async function addBankMethodAction(_prev: MethodState, formData: FormData): Promise<MethodState> {
  const user = await requireUser();
  const parsed = bankMethodSchema.safeParse({
    label: formData.get("label") || formData.get("bankName"),
    bankName: formData.get("bankName"),
    accountName: formData.get("accountName"),
    accountNumber: formData.get("accountNumber"),
    isDefault: formData.get("isDefault") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const makeDefault = parsed.data.isDefault || !(await hasAnyMethod(user.id));
  if (makeDefault) await clearDefault(user.id);

  const supabase = await createClient();
  const { error } = await supabase.from("payment_methods").insert({
    user_id: user.id,
    type: "bank",
    label: parsed.data.label,
    bank_name: parsed.data.bankName,
    account_name: parsed.data.accountName,
    account_number: parsed.data.accountNumber.replace(/\s+/g, " "),
    is_default: makeDefault,
  });
  if (error) return { error: error.message };
  revalidatePath("/profile/payment-methods");
  return { ok: true, message: "Rekening disimpan." };
}

/** Dipanggil setelah gambar QRIS berhasil diunggah ke storage dari browser. */
export async function addQrisMethodAction(input: {
  label: string;
  accountName: string;
  isDefault: boolean;
  path: string;
}): Promise<MethodState> {
  const user = await requireUser();
  const parsed = qrisMethodSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  // Path wajib berada di folder milik pengguna sendiri.
  if (!new RegExp(`^${user.id}/[A-Za-z0-9._-]{1,100}$`).test(input.path)) {
    return { error: "Lokasi file QRIS tidak valid." };
  }

  const makeDefault = parsed.data.isDefault || !(await hasAnyMethod(user.id));
  if (makeDefault) await clearDefault(user.id);

  const supabase = await createClient();
  const { error } = await supabase.from("payment_methods").insert({
    user_id: user.id,
    type: "qris",
    label: parsed.data.label,
    account_name: parsed.data.accountName || null,
    qris_image_path: input.path,
    is_default: makeDefault,
  });
  if (error) {
    await supabase.storage.from("qris").remove([input.path]);
    return { error: error.message };
  }
  revalidatePath("/profile/payment-methods");
  return { ok: true, message: "QRIS disimpan." };
}

export async function setDefaultMethodAction(methodId: string): Promise<MethodState> {
  const user = await requireUser();
  const id = uuidSchema.safeParse(methodId);
  if (!id.success) return { error: "Data tidak valid." };
  await clearDefault(user.id);
  const supabase = await createClient();
  const { error } = await supabase.from("payment_methods").update({ is_default: true }).eq("id", id.data).eq("user_id", user.id);
  if (error) return { error: error.message };
  revalidatePath("/profile/payment-methods");
  return { ok: true, message: "Metode utama diperbarui." };
}

export async function deleteMethodAction(methodId: string): Promise<MethodState> {
  const user = await requireUser();
  const id = uuidSchema.safeParse(methodId);
  if (!id.success) return { error: "Data tidak valid." };
  const supabase = await createClient();
  const { data: method } = await supabase
    .from("payment_methods")
    .select("qris_image_path")
    .eq("id", id.data)
    .eq("user_id", user.id)
    .maybeSingle();
  const { error, count } = await supabase
    .from("payment_methods")
    .delete({ count: "exact" })
    .eq("id", id.data)
    .eq("user_id", user.id);
  if (error) return { error: error.message };
  if (!count) return { error: "Metode tidak ditemukan." };
  const path = (method as { qris_image_path: string | null } | null)?.qris_image_path;
  if (path) await supabase.storage.from("qris").remove([path]);
  revalidatePath("/profile/payment-methods");
  return { ok: true, message: "Metode pembayaran dihapus." };
}

export async function updateProfileAction(_prev: MethodState, formData: FormData): Promise<MethodState> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse({ displayName: formData.get("displayName") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ display_name: parsed.data.displayName }).eq("id", user.id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Profil diperbarui." };
}
