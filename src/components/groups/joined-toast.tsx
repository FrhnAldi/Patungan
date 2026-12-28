"use client";

import { useEffect } from "react";
import { toast } from "sonner";

export function JoinedToast({ name }: { name: string }) {
  useEffect(() => {
    toast.success(`Kamu bergabung ke ${name}`);
    // Bersihkan query agar toast tidak muncul lagi saat refresh.
    const url = new URL(window.location.href);
    url.searchParams.delete("joined");
    window.history.replaceState(null, "", url.toString());
  }, [name]);
  return null;
}
