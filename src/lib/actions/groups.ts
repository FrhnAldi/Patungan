"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, requireUser } from "@/lib/supabase/server";
import { eventSchema, groupNameSchema, uuidSchema } from "@/lib/validations";
import type { EventStatus } from "@/types/db";

export type ActionState = { error?: string; ok?: boolean; message?: string } | null;

export async function createGroupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser();
  const parsed = groupNameSchema.safeParse(formData.get("name"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_group", { p_name: parsed.data });
  if (error) return { error: error.message };
  revalidatePath("/groups");
  redirect(`/groups/${data as string}/invite?created=1`);
}

export async function renameGroupAction(groupId: string, name: string): Promise<ActionState> {
  await requireUser();
  const id = uuidSchema.safeParse(groupId);
  const parsed = groupNameSchema.safeParse(name);
  if (!id.success || !parsed.success) return { error: parsed.error?.issues[0]?.message ?? "Data tidak valid." };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("groups")
    .update({ name: parsed.data }, { count: "exact" })
    .eq("id", id.data);
  if (error) return { error: error.message };
  if (!count) return { error: "Hanya owner yang dapat mengganti nama kelompok." };
  revalidatePath(`/groups/${id.data}`);
  return { ok: true };
}

export async function joinGroupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser();
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  if (!/^[0-9A-F]{6,12}$/.test(code)) return { error: "Kode undangan tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_group", { p_code: code });
  if (error) return { error: error.message };
  revalidatePath("/groups");
  revalidatePath("/dashboard");
  redirect(`/groups/${data as string}?joined=1`);
}

export async function regenerateInviteAction(groupId: string): Promise<ActionState> {
  await requireUser();
  const id = uuidSchema.safeParse(groupId);
  if (!id.success) return { error: "Kelompok tidak valid." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("regenerate_invite_code", { p_group_id: id.data });
  if (error) return { error: error.message };
  revalidatePath(`/groups/${id.data}/invite`);
  return { ok: true, message: "Kode undangan baru dibuat. Kode lama tidak berlaku lagi." };
}

export async function leaveGroupAction(groupId: string): Promise<ActionState> {
  await requireUser();
  const id = uuidSchema.safeParse(groupId);
  if (!id.success) return { error: "Kelompok tidak valid." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("leave_group", { p_group_id: id.data });
  if (error) return { error: error.message };
  revalidatePath("/groups");
  redirect("/groups");
}

export async function deleteGroupAction(groupId: string): Promise<ActionState> {
  await requireUser();
  const id = uuidSchema.safeParse(groupId);
  if (!id.success) return { error: "Kelompok tidak valid." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("groups").delete({ count: "exact" }).eq("id", id.data);
  if (error) return { error: error.message };
  if (!count) return { error: "Hanya owner yang dapat menghapus kelompok." };
  revalidatePath("/groups");
  redirect("/groups");
}

export async function createEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = eventSchema.safeParse({
    groupId: formData.get("groupId"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    eventDate: formData.get("eventDate"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .insert({
      group_id: parsed.data.groupId,
      title: parsed.data.title,
      description: parsed.data.description || null,
      // Simpan tengah hari WIB agar tanggal tidak bergeser karena zona waktu.
      event_date: `${parsed.data.eventDate}T12:00:00+07:00`,
      created_by: user.id,
      status: "active",
    })
    .select("id")
    .single();
  if (error) {
    return {
      error: error.code === "42501" ? "Kamu bukan anggota kelompok ini." : error.message,
    };
  }
  revalidatePath("/dashboard");
  revalidatePath(`/groups/${parsed.data.groupId}`);
  redirect(`/events/${(data as { id: string }).id}`);
}

const EVENT_STATUSES: EventStatus[] = ["draft", "active", "settled", "archived"];

export async function updateEventStatusAction(eventId: string, status: EventStatus): Promise<ActionState> {
  await requireUser();
  const id = uuidSchema.safeParse(eventId);
  if (!id.success || !EVENT_STATUSES.includes(status)) return { error: "Data tidak valid." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("events").update({ status }, { count: "exact" }).eq("id", id.data);
  if (error) return { error: error.message };
  if (!count) return { error: "Kegiatan tidak ditemukan." };
  revalidatePath(`/events/${id.data}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function deleteEventAction(eventId: string, groupId: string): Promise<ActionState> {
  await requireUser();
  const id = uuidSchema.safeParse(eventId);
  if (!id.success) return { error: "Kegiatan tidak valid." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("events").delete({ count: "exact" }).eq("id", id.data);
  if (error) return { error: error.message };
  if (!count) return { error: "Hanya pembuat kegiatan atau owner kelompok yang dapat menghapus." };
  revalidatePath("/dashboard");
  redirect(uuidSchema.safeParse(groupId).success ? `/groups/${groupId}` : "/groups");
}
