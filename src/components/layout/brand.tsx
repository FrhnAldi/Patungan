import { APP_NAME, cn } from "@/lib/utils";

/** Tanda: satu lembar struk yang terbelah dua. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={cn("size-7", className)} aria-hidden>
      <rect width="28" height="28" rx="7" fill="#1b1b18" />
      <path d="M8 7.5h6.5v13l-1.6-1.1-1.6 1.1-1.7-1.1L8 20.5v-13Z" fill="#fff" />
      <path d="M16.5 7.5H20v13l-1.75-1.1-1.75 1.1v-13Z" fill="#9abcab" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{APP_NAME}</span>
    </span>
  );
}
