import { Badge } from "@/components/ui/badge";
import type { EventStatus } from "@/types/db";

const MAP: Record<EventStatus, { label: string; className: string }> = {
  draft: { label: "Draf", className: "bg-stone-100 text-stone-700" },
  active: { label: "Aktif", className: "bg-brand-50 text-brand-800" },
  settled: { label: "Selesai", className: "bg-stone-50 text-stone-800" },
  archived: { label: "Diarsipkan", className: "bg-stone-100 text-stone-600" },
};

export function EventStatusBadge({ status }: { status: EventStatus }) {
  const s = MAP[status];
  return <Badge className={s.className}>{s.label}</Badge>;
}

export const EVENT_STATUS_LABEL: Record<EventStatus, string> = {
  draft: "Draf",
  active: "Aktif",
  settled: "Selesai",
  archived: "Diarsipkan",
};
