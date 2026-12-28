"use client";

import { useTransition } from "react";
import { Archive, CheckCheck, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ActionButton } from "@/components/ui/action-button";
import { deleteEventAction, updateEventStatusAction } from "@/lib/actions/groups";
import type { EventStatus } from "@/types/db";

export function EventActions({
  eventId,
  groupId,
  status,
  canDelete,
}: {
  eventId: string;
  groupId: string;
  status: EventStatus;
  canDelete: boolean;
}) {
  const [pending, startTransition] = useTransition();

  const setStatus = (next: EventStatus, message: string) =>
    startTransition(async () => {
      const res = await updateEventStatusAction(eventId, next);
      if (res?.error) toast.error(res.error);
      else toast.success(message);
    });

  return (
    <details className="relative">
      <summary
        className="flex h-11 cursor-pointer list-none items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-canvas [&::-webkit-details-marker]:hidden"
        aria-label="Opsi kegiatan"
      >
        Opsi
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-60 rounded-xl border border-line bg-surface p-2 shadow-[var(--shadow-lift)] animate-fade-up">
        {status !== "settled" ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus("settled", "Kegiatan ditandai selesai")}
            className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-canvas"
          >
            <CheckCheck className="size-4 text-brand-600" aria-hidden /> Tandai selesai
          </button>
        ) : null}
        {status !== "archived" ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus("archived", "Kegiatan diarsipkan")}
            className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-canvas"
          >
            <Archive className="size-4 text-muted" aria-hidden /> Arsipkan
          </button>
        ) : null}
        {status !== "active" ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus("active", "Kegiatan aktif kembali")}
            className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-canvas"
          >
            <RotateCcw className="size-4 text-muted" aria-hidden /> Aktifkan kembali
          </button>
        ) : null}
        {canDelete ? (
          <ActionButton
            action={deleteEventAction.bind(null, eventId, groupId)}
            variant="ghost"
            className="h-11 w-full justify-start px-3 text-coral-700 hover:bg-coral-50"
            icon={<Trash2 className="size-4" aria-hidden />}
            confirm={{
              title: "Hapus kegiatan ini?",
              description:
                "Semua transaksi dan tagihan di kegiatan ini ikut terhapus. Riwayat status pembayaran tetap tersimpan di log audit.",
              confirmLabel: "Hapus",
              danger: true,
            }}
          >
            Hapus kegiatan
          </ActionButton>
        ) : null}
      </div>
    </details>
  );
}
