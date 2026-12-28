"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowRight, Check, Scale, Send, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { netSettlementAction, type NetOp } from "@/lib/actions/transactions";
import { formatRupiah } from "@/lib/formatters";

interface Party {
  id: string;
  name: string;
}

interface CommonProps {
  eventId: string;
  viewerId: string;
  from: Party;
  to: Party;
  gross: number;
  offset: number;
  net: number;
  /** Rekening/QRIS penerima, ditampilkan kepada yang harus transfer. */
  method?: ReactNode;
}

/** Pasangan yang saling berutang dan belum diproses: tampilkan hitungan + tombol lapor. */
export function NetPairCard(props: CommonProps & { even: boolean }) {
  const { from, to, viewerId, even } = props;
  // Jika impas, siapa pun dari keduanya boleh melapor.
  const reporter = viewerId === from.id ? from : even && viewerId === to.id ? to : null;
  const counterpart = reporter?.id === to.id ? from : to;
  return (
    <NetCardShell {...props}>
      {reporter ? (
        <NetAction
          op="report"
          eventId={props.eventId}
          counterpartId={counterpart.id}
          label={props.net === 0 ? "Tandai saling impas" : "Saya sudah bayar bersih"}
          icon={props.net === 0 ? <Scale className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />}
          title={props.net === 0 ? "Tandai saling impas?" : "Sudah transfer selisihnya?"}
          body={
            props.net === 0
              ? `Utang kalian sama besar (${formatRupiah(props.gross)}). Tidak ada yang perlu ditransfer. ${counterpart.name} akan diminta mengonfirmasi.`
              : `Kamu melaporkan transfer ${formatRupiah(props.net)} ke ${to.name}. Setelah ${to.name} mengonfirmasi, tagihanmu ${formatRupiah(props.gross)} dan tagihan ${to.name} ${formatRupiah(props.offset)} sama-sama lunas.`
          }
          cta={props.net === 0 ? "Ya, tandai impas" : "Ya, sudah transfer"}
          notePlaceholder="Catatan opsional, mis. via BCA jam 20.15"
          method={props.net > 0 ? props.method : undefined}
        />
      ) : (
        <p className="text-[13px] text-muted">
          {viewerId === to.id
            ? `Tunggu ${from.name} melaporkan transfer ${formatRupiah(props.net)}.`
            : `${from.name} cukup transfer ${formatRupiah(props.net)} ke ${to.name}.`}
        </p>
      )}
    </NetCardShell>
  );
}

/** Bayar bersih yang sudah dilaporkan dan menunggu konfirmasi penerima. */
export function PendingNetCard(props: CommonProps & { netId: string; note: string | null }) {
  const { from, to, viewerId, netId, eventId, net } = props;
  let actions: ReactNode;
  if (viewerId === to.id) {
    actions = (
      <div className="flex gap-2">
        <NetAction
          op="reject"
          eventId={eventId}
          netId={netId}
          variant="outline"
          label="Tolak"
          icon={<X className="size-4" aria-hidden />}
          title="Tolak bayar bersih?"
          body={`Gunakan jika transfer ${formatRupiah(net)} dari ${from.name} belum masuk. Semua tagihan terkait dibuka kembali.`}
          cta="Tolak"
          danger
          notePlaceholder="Alasan, mis. belum masuk di mutasi"
        />
        <NetAction
          op="confirm"
          eventId={eventId}
          netId={netId}
          label="Konfirmasi"
          icon={<Check className="size-4" aria-hidden />}
          title="Konfirmasi bayar bersih?"
          body={
            net === 0
              ? `Utang kamu dan ${from.name} saling impas. Semua tagihan di antara kalian di kegiatan ini akan ditandai lunas.`
              : `Pastikan ${formatRupiah(net)} dari ${from.name} sudah masuk. Tagihan ${from.name} ${formatRupiah(props.gross)} dan tagihanmu ${formatRupiah(props.offset)} akan ditandai lunas.`
          }
          cta="Konfirmasi lunas"
        />
      </div>
    );
  } else if (viewerId === from.id) {
    actions = (
      <NetAction
        op="cancel"
        eventId={eventId}
        netId={netId}
        variant="ghost"
        label="Batalkan laporan"
        icon={<Undo2 className="size-4" aria-hidden />}
        title="Batalkan bayar bersih?"
        body="Semua tagihan terkait kembali menjadi belum bayar. Kamu bisa melapor ulang nanti."
        cta="Batalkan"
      />
    );
  }

  return (
    <NetCardShell {...props} status={`Menunggu konfirmasi ${to.id === viewerId ? "kamu" : to.name}`}>
      {props.note ? <p className="mb-3 text-[13px] text-muted">Catatan: {props.note}</p> : null}
      {actions ?? null}
    </NetCardShell>
  );
}

function NetCardShell({
  from,
  to,
  gross,
  offset,
  net,
  status,
  children,
}: CommonProps & { status?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-white">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-medium">
            <span className="truncate">{from.name}</span>
            <ArrowRight className="size-3.5 shrink-0 text-muted" aria-hidden />
            <span className="truncate">{to.name}</span>
          </div>
          {status ? (
            <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-amber-800">
              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
              {status}
            </div>
          ) : null}
        </div>
        <div className="text-right">
          <div className="tabular text-lg font-semibold leading-tight tracking-[-0.01em]">{formatRupiah(net)}</div>
          <div className="text-[11px] text-muted">{net === 0 ? "saling impas" : "cukup transfer"}</div>
        </div>
      </div>
      <dl className="mx-4 mt-3 space-y-1 border-t border-dashed border-line pt-3 text-[13px]">
        <div className="flex justify-between gap-3">
          <dt className="text-muted">
            {from.name} ke {to.name}
          </dt>
          <dd className="tabular">{formatRupiah(gross)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted">
            Dipotong utang {to.name} ke {from.name}
          </dt>
          <dd className="tabular">−{formatRupiah(offset)}</dd>
        </div>
      </dl>
      <div className="px-4 pb-4 pt-3">{children}</div>
    </div>
  );
}

function NetAction({
  op,
  eventId,
  netId,
  counterpartId,
  label,
  icon,
  title,
  body,
  cta,
  notePlaceholder,
  method,
  variant = "primary",
  danger,
}: {
  op: NetOp;
  eventId: string;
  netId?: string;
  counterpartId?: string;
  label: string;
  icon: ReactNode;
  title: string;
  body: string;
  cta: string;
  notePlaceholder?: string;
  method?: ReactNode;
  variant?: "primary" | "outline" | "ghost";
  danger?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = `net-${op}-${netId ?? counterpartId}`;

  const run = () =>
    startTransition(async () => {
      const res = await netSettlementAction(op, { eventId, netId, counterpartId, note });
      if (res?.error) toast.error(res.error);
      else {
        toast.success(res?.message ?? "Tersimpan");
        dialog.current?.close();
      }
    });

  return (
    <>
      <Button
        size="sm"
        variant={variant}
        icon={icon}
        onClick={() => {
          setNote("");
          dialog.current?.showModal();
        }}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-[var(--shadow-lift)] open:animate-sheet-up"
        onClick={(e) => {
          if (e.target === e.currentTarget && !pending) e.currentTarget.close();
        }}
      >
        <div className="p-6">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
          {method ? <div className="mt-4">{method}</div> : null}
          {notePlaceholder ? (
            <Textarea
              aria-label="Catatan"
              className="mt-4 min-h-20 text-sm"
              placeholder={notePlaceholder}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          ) : null}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Button variant="outline" onClick={() => dialog.current?.close()} disabled={pending}>
              Batal
            </Button>
            <Button variant={danger ? "danger" : "primary"} onClick={run} loading={pending}>
              {cta}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
