"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="max-w-md py-12">
      <p className="eyebrow text-coral-700">Gagal memuat</p>
      <h1 className="mt-1 text-xl font-semibold tracking-[-0.01em]">Data tidak bisa dimuat</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Periksa koneksi internet lalu coba lagi. Jika masalah berlanjut, pesan di bawah membantu menemukan penyebabnya.
      </p>
      {error.message || error.digest ? (
        <pre className="mt-4 whitespace-pre-wrap break-words rounded-md border border-line bg-canvas p-3 font-mono text-xs text-ink-soft">
          {error.message}
          {error.digest ? `\nKode: ${error.digest}` : ""}
        </pre>
      ) : null}
      <Button className="mt-6" variant="outline" onClick={reset} icon={<RotateCcw className="size-4" aria-hidden />}>
        Coba lagi
      </Button>
    </div>
  );
}
