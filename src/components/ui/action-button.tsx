"use client";

import { useRef, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "./button";

type Result = { error?: string; ok?: boolean; message?: string } | null | void;

export interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

/**
 * Tombol yang menjalankan server action, opsional dengan dialog konfirmasi.
 * Hasil ditampilkan sebagai toast.
 */
export function ActionButton({
  action,
  children,
  confirm,
  successMessage,
  variant = "outline",
  size = "md",
  className,
  icon,
  disabled,
}: {
  action: () => Promise<Result>;
  children: ReactNode;
  confirm?: ConfirmOptions;
  successMessage?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline" | "dark";
  size?: "sm" | "md" | "lg" | "icon";
  className?: string;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const run = () => {
    startTransition(async () => {
      try {
        const res = await action();
        if (res && res.error) {
          toast.error(res.error);
        } else {
          dialogRef.current?.close();
          const msg = (res && res.message) || successMessage;
          if (msg) toast.success(msg);
        }
      } catch (err) {
        // redirect() dari server action dilempar sebagai error khusus Next.js; biarkan lewat.
        if (err && typeof err === "object" && "digest" in err && String(err.digest).startsWith("NEXT_REDIRECT")) {
          throw err;
        }
        toast.error("Terjadi kesalahan. Coba lagi.");
      }
    });
  };

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        icon={icon}
        loading={pending && !confirm}
        disabled={disabled}
        onClick={() => (confirm ? dialogRef.current?.showModal() : run())}
      >
        {children}
      </Button>
      {confirm ? (
        <dialog
          ref={dialogRef}
          aria-labelledby="confirm-title"
          className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-[var(--shadow-lift)] open:animate-sheet-up"
          onClick={(e) => {
            if (e.target === e.currentTarget && !pending) e.currentTarget.close();
          }}
        >
          <div className="p-6">
            <h2 id="confirm-title" className="text-base font-semibold">
              {confirm.title}
            </h2>
            {confirm.description ? <div className="mt-2 text-sm leading-relaxed text-muted">{confirm.description}</div> : null}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button type="button" variant="outline" onClick={() => dialogRef.current?.close()} disabled={pending}>
                Batal
              </Button>
              <Button type="button" variant={confirm.danger ? "danger" : "primary"} onClick={run} loading={pending}>
                {confirm.confirmLabel ?? "Lanjutkan"}
              </Button>
            </div>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
