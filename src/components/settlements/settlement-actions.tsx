"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Check, Send, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { updateSettlementAction } from "@/lib/actions/transactions";
import { formatRupiah } from "@/lib/formatters";
import type { SettlementStatus } from "@/types/db";

type Op = "report" | "confirm" | "reject" | "reopen";

/**
 * Tombol status pembayaran:
 * - Debitur: "Saya sudah transfer" (unpaid/rejected → reported)
 * - Penerima: "Konfirmasi lunas", "Tolak", atau "Batalkan konfirmasi"
 */
export function SettlementActions({
  settlementId,
  status,
  role,
  amount,
  counterpartName,
  size = "md",
  netId,
}: {
  settlementId: string;
  status: SettlementStatus;
  /** Diisi jika tagihan ini termasuk bayar bersih (saling potong). */
  netId?: string | null;
  role: "debtor" | "payer";
  amount: number;
  counterpartName: string;
  size?: "sm" | "md";
}) {
  const [pending, startTransition] = useTransition();
  const [op, setOp] = useState<Op | null>(null);
  const [note, setNote] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  const open = (o: Op) => {
    setOp(o);
    setNote("");
    dialog.current?.showModal();
  };

  const run = () => {
    if (!op) return;
    startTransition(async () => {
      const res = await updateSettlementAction(settlementId, op, note);
      if (res?.error) toast.error(res.error);
      else {
        toast.success(res?.message ?? "Tersimpan");
        dialog.current?.close();
      }
    });
  };

  const btnSize = size === "sm" ? "sm" : "md";
  let buttons: ReactNode = null;

  // Sedang diproses lewat bayar bersih: aksinya ada di halaman kegiatan.
  if (netId && status === "reported") {
    return <span className="text-[13px] text-muted">Diproses lewat bayar bersih di halaman kegiatan</span>;
  }

  if (role === "debtor" && (status === "unpaid" || status === "rejected")) {
    buttons = (
      <Button size={btnSize} onClick={() => open("report")} icon={<Send className="size-4" aria-hidden />}>
        Saya sudah transfer
      </Button>
    );
  } else if (role === "payer" && status === "reported") {
    buttons = (
      <div className="flex gap-2">
        <Button size={btnSize} variant="outline" onClick={() => open("reject")} icon={<X className="size-4" aria-hidden />}>
          Tolak
        </Button>
        <Button size={btnSize} onClick={() => open("confirm")} icon={<Check className="size-4" aria-hidden />}>
          Konfirmasi lunas
        </Button>
      </div>
    );
  } else if (role === "payer" && (status === "unpaid" || status === "rejected")) {
    buttons = (
      <Button size={btnSize} variant="secondary" onClick={() => open("confirm")} icon={<Check className="size-4" aria-hidden />}>
        Tandai lunas
      </Button>
    );
  } else if (role === "payer" && status === "confirmed") {
    buttons = (
      <Button size={btnSize} variant="ghost" onClick={() => open("reopen")} icon={<Undo2 className="size-4" aria-hidden />}>
        Batalkan
      </Button>
    );
  }

  if (!buttons) return null;

  const copy: Record<Op, { title: string; body: string; cta: string; notePlaceholder?: string }> = {
    report: {
      title: "Sudah transfer?",
      body: `Kamu akan melaporkan transfer ${formatRupiah(amount)} ke ${counterpartName}. Status menjadi "Menunggu konfirmasi" sampai ${counterpartName} mengecek mutasinya.`,
      cta: "Ya, sudah transfer",
      notePlaceholder: "Catatan opsional, mis. via BCA jam 20.15",
    },
    confirm: {
      title: "Konfirmasi lunas?",
      body: `Pastikan ${formatRupiah(amount)} dari ${counterpartName} sudah masuk di rekening/e-wallet kamu. Aplikasi tidak memeriksa transfer secara otomatis.`,
      cta: "Konfirmasi lunas",
    },
    reject: {
      title: "Tolak laporan transfer?",
      body: `Gunakan jika transfer dari ${counterpartName} belum masuk. ${counterpartName} bisa melapor ulang.`,
      cta: "Tolak",
      notePlaceholder: "Alasan, mis. belum masuk di mutasi",
    },
    reopen: {
      title: "Batalkan konfirmasi?",
      body: `Status kembali menjadi "Belum bayar". Riwayat tetap tercatat.`,
      cta: "Batalkan konfirmasi",
    },
  };
  const c = op ? copy[op] : null;

  return (
    <>
      {buttons}
      <dialog
        ref={dialog}
        aria-labelledby={`settle-${settlementId}`}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-[var(--shadow-lift)] open:animate-sheet-up"
        onClick={(e) => {
          if (e.target === e.currentTarget && !pending) e.currentTarget.close();
        }}
      >
        {c ? (
          <div className="p-6">
            <h2 id={`settle-${settlementId}`} className="text-lg font-semibold">
              {c.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{c.body}</p>
            {c.notePlaceholder ? (
              <Textarea
                aria-label="Catatan"
                className="mt-4 min-h-20 text-sm"
                placeholder={c.notePlaceholder}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            ) : null}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button variant="outline" onClick={() => dialog.current?.close()} disabled={pending}>
                Batal
              </Button>
              <Button variant={op === "reject" ? "danger" : "primary"} onClick={run} loading={pending}>
                {c.cta}
              </Button>
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
