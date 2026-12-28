"use client";

import { useRef } from "react";
import { Expand, X } from "lucide-react";

/** Gambar QRIS dari signed URL; bisa diperbesar agar mudah di-scan. */
export function QrisImage({ url, label, compact }: { url: string; label: string; compact?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className="group relative mt-3 block w-full overflow-hidden rounded-lg border border-line bg-white p-3"
        aria-label={`Perbesar QRIS ${label}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- signed URL privat berumur pendek */}
        <img
          src={url}
          alt={`QRIS ${label}`}
          className={compact ? "mx-auto max-h-48 w-auto object-contain" : "mx-auto max-h-80 w-auto object-contain"}
          loading="lazy"
        />
        <span className="absolute right-2 top-2 flex size-9 items-center justify-center rounded-lg bg-ink/70 text-white opacity-90">
          <Expand className="size-4" aria-hidden />
        </span>
      </button>
      <dialog
        ref={ref}
        className="m-auto max-h-[95dvh] w-[calc(100%-1.5rem)] max-w-md rounded-2xl bg-white p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        aria-label={`QRIS ${label}`}
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold">{label}</span>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="flex size-10 items-center justify-center rounded-lg hover:bg-canvas"
            aria-label="Tutup"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- signed URL privat berumur pendek */}
        <img src={url} alt={`QRIS ${label}`} className="mx-auto w-full object-contain" />
        <p className="mt-3 text-center text-xs text-muted">Scan dengan aplikasi bank/e-wallet. Pastikan nominal sesuai.</p>
      </dialog>
    </>
  );
}
