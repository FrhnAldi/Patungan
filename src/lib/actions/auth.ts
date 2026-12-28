"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/navigation";
import { createClient } from "@/lib/supabase/server";
import { authSchema, profileSchema, registerSchema } from "@/lib/validations";

export type AuthState = { error?: string; success?: string; fields?: Record<string, string> } | null;

async function originFromHeaders(): Promise<string> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Email atau kata sandi salah.";
  if (m.includes("email not confirmed")) return "Email belum dikonfirmasi. Matikan \"Confirm email\" di Supabase atau buka tautan di email kamu.";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "Email ini sudah terdaftar. Silakan masuk.";
  if (m.includes("anonymous sign-ins are disabled"))
    return "Mode tanpa login belum aktif. Nyalakan \"Allow anonymous sign-ins\" di Supabase (Authentication → Sign In / Providers).";
  if (m.includes("rate limit")) return "Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.";
  if (m.includes("password")) return "Kata sandi tidak memenuhi syarat (minimal 8 karakter).";
  return message;
}

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = authSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid.", fields: { email } };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: translateAuthError(error.message), fields: { email } };

  redirect(safeNext(formData.get("next")));
}

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const fields = {
    email: String(formData.get("email") ?? ""),
    displayName: String(formData.get("displayName") ?? ""),
  };
  const parsed = registerSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    displayName: formData.get("displayName"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid.", fields };
  }

  const next = safeNext(formData.get("next"));
  const origin = await originFromHeaders();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: translateAuthError(error.message), fields };

  // Supabase mengembalikan user tanpa identities jika email sudah terdaftar.
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { error: "Email ini sudah terdaftar. Silakan masuk.", fields };
  }

  // Dengan "Confirm email" dimatikan di Supabase, signUp langsung memberi sesi.
  if (data.session) redirect(next);

  return {
    success:
      "Proyek Supabase ini masih mewajibkan konfirmasi email. Matikan opsi \"Confirm email\" di Supabase (Authentication → Sign In / Providers → Email) agar pendaftaran langsung masuk, atau buka tautan yang dikirim ke " +
      parsed.data.email +
      ".",
    fields,
  };
}

/**
 * Mulai tanpa login: membuat akun anonim Supabase dengan nama panggilan.
 * Sesi tetap dikelola Supabase Auth sehingga RLS bekerja seperti biasa.
 */
export async function startAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const displayName = String(formData.get("displayName") ?? "");
  const parsed = profileSchema.safeParse({ displayName });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Nama tidak valid.", fields: { displayName } };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInAnonymously({
    options: { data: { display_name: parsed.data.displayName } },
  });
  if (error) return { error: translateAuthError(error.message), fields: { displayName } };

  redirect(safeNext(formData.get("next")));
}
