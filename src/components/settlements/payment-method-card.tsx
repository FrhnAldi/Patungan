import { Landmark, QrCode } from "lucide-react";
import type { PaymentMethod } from "@/types/db";
import { CopyButton } from "./copy-button";
import { QrisImage } from "./qris-image";

export function PaymentMethodCard({
  method,
  qrisUrl,
  compact,
}: {
  method: PaymentMethod | null | undefined;
  qrisUrl?: string;
  compact?: boolean;
}) {
  if (!method) {
    return (
      <div className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">
        Pembayar belum memilih rekening/QRIS untuk transaksi ini. Tanyakan langsung ke pembayar.
      </div>
    );
  }
  if (method.type === "qris") {
    return (
      <div className="rounded-xl border border-line bg-surface p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-md border border-line bg-canvas text-ink-soft">
            <QrCode className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{method.label}</div>
            <div className="text-xs text-muted">QRIS{method.account_name ? ` · a.n. ${method.account_name}` : ""}</div>
          </div>
        </div>
        {qrisUrl ? (
          <QrisImage url={qrisUrl} label={method.label} compact={compact} />
        ) : (
          <p className="mt-3 text-sm text-muted">Gambar QRIS tidak dapat dimuat.</p>
        )}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-md border border-line bg-canvas text-ink-soft">
          <Landmark className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-muted">{method.bank_name ?? method.label}</div>
          <div className="tabular truncate text-lg font-semibold tracking-wide">{method.account_number}</div>
          {method.account_name ? <div className="truncate text-xs text-muted">a.n. {method.account_name}</div> : null}
        </div>
        {method.account_number ? <CopyButton value={method.account_number} label="Nomor rekening" /> : null}
      </div>
    </div>
  );
}
