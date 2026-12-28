import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { formatRupiah } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export function Money({ amount, className }: { amount: number; className?: string }) {
  return <span className={cn("tabular", className)}>{formatRupiah(amount)}</span>;
}

export function PageHeader({
  title,
  subtitle,
  back,
  action,
  eyebrow,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: string;
  action?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-7">
      {back ? (
        <Link
          href={back}
          className="-ml-1 mb-4 inline-flex h-9 items-center gap-1.5 rounded-md px-1 text-sm text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden />
          Kembali
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {eyebrow ? <div className="eyebrow mb-1">{eyebrow}</div> : null}
          <h1 className="text-[1.625rem] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[1.875rem]">
            {title}
          </h1>
          {subtitle ? <div className="mt-1.5 max-w-[60ch] text-sm text-muted">{subtitle}</div> : null}
        </div>
        {action ? <div className="flex shrink-0 gap-2">{action}</div> : null}
      </div>
    </header>
  );
}

/** Keadaan kosong: rata kiri, tenang, dengan satu aksi jelas. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-[var(--radius-card)] border border-dashed border-line-strong px-5 py-8 sm:px-7", className)}>
      {icon ? <div className="mb-3 text-muted [&_svg]:size-5 [&_svg]:stroke-[1.75]">{icon}</div> : null}
      <h3 className="text-[15px] font-medium text-ink">{title}</h3>
      {description ? <p className="mt-1 max-w-[52ch] text-sm leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn("border-line", className)} />;
}
