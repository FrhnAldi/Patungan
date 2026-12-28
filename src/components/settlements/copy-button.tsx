"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value.replace(/[\s.-]/g, ""));
          setDone(true);
          toast.success(`${label} disalin`);
          setTimeout(() => setDone(false), 1800);
        } catch {
          toast.error("Gagal menyalin");
        }
      }}
      aria-label={`Salin ${label}`}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 rounded-lg bg-ink px-3 text-sm font-medium text-white transition-colors hover:bg-[#33322d]",
        className,
      )}
    >
      {done ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {done ? "Tersalin" : "Salin"}
    </button>
  );
}
