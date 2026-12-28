import type { ReactNode } from "react";
import type { SettlementStatus } from "@/types/db";
import { cn } from "@/lib/utils";

export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-[5px] px-2 text-xs font-medium",
        className,
      )}
    >
      {children}
    </span>
  );
}

export const SETTLEMENT_STATUS: Record<SettlementStatus, { label: string; className: string; dot: string }> = {
  unpaid: { label: "Belum bayar", className: "bg-coral-50 text-coral-700", dot: "bg-coral-500" },
  reported: { label: "Menunggu konfirmasi", className: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  confirmed: { label: "Lunas", className: "bg-brand-50 text-brand-700", dot: "bg-brand-500" },
  rejected: { label: "Ditolak", className: "bg-stone-100 text-stone-700", dot: "bg-stone-400" },
};

export function StatusBadge({ status }: { status: SettlementStatus }) {
  const s = SETTLEMENT_STATUS[status];
  return (
    <Badge className={s.className}>
      <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden />
      {s.label}
    </Badge>
  );
}
