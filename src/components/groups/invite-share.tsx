"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function InviteShare({ code, link, groupName }: { code: string; link: string; groupName: string }) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const canShare = useSyncExternalStore(
    () => () => {},
    () => typeof navigator.share === "function",
    () => false,
  );

  const copy = async (value: string, kind: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      toast.success(kind === "code" ? "Kode disalin" : "Tautan disalin");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast.error("Gagal menyalin. Salin secara manual.");
    }
  };

  const share = async () => {
    try {
      await navigator.share({
        title: `Gabung ${groupName} di Patungan`,
        text: `Yuk gabung kelompok "${groupName}" untuk patungan. Kode: ${code}`,
        url: link,
      });
    } catch {
      // Dibatalkan pengguna.
    }
  };

  return (
    <div className="p-5 sm:p-6">
      <div className="text-xs font-semibold text-muted">Kode undangan</div>
      <button
        type="button"
        onClick={() => copy(code, "code")}
        className="mt-2 flex w-full items-center justify-between gap-3 rounded-xl border-2 border-dashed border-brand-200 bg-brand-50 px-5 py-4 text-left transition-colors hover:border-brand-400"
        aria-label={`Salin kode ${code}`}
      >
        <span className="font-mono text-2xl font-semibold tracking-[0.25em] text-brand-800 sm:text-3xl">{code}</span>
        {copied === "code" ? (
          <Check className="size-5 text-brand-600" aria-hidden />
        ) : (
          <Copy className="size-5 text-brand-600" aria-hidden />
        )}
      </button>

      <div className="mt-5 text-xs font-semibold text-muted">Tautan undangan</div>
      <div className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2.5">
        <span className="min-w-0 flex-1 truncate text-sm text-ink-soft">{link}</span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => copy(link, "link")}
          icon={copied === "link" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        >
          Salin tautan
        </Button>
        {canShare ? (
          <Button type="button" onClick={share} icon={<Share2 className="size-4" aria-hidden />}>
            Bagikan
          </Button>
        ) : (
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`Yuk gabung kelompok "${groupName}" di Patungan: ${link}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-white hover:bg-[#33322d]"
          >
            <Share2 className="size-4" aria-hidden /> Kirim via WhatsApp
          </a>
        )}
      </div>
    </div>
  );
}
