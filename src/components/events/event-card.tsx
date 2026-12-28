import Link from "next/link";
import { CalendarDays, ChevronRight, ReceiptText } from "lucide-react";
import { Money } from "@/components/ui/misc";
import { formatDate } from "@/lib/formatters";
import type { EventSummary } from "@/lib/data/queries";
import { EventStatusBadge } from "./event-status";

export function EventCard({ event, showGroup = true }: { event: EventSummary; showGroup?: boolean }) {
  return (
    <Link
      href={`/events/${event.id}`}
      className="group flex flex-col rounded-[var(--radius-card)] border border-line/70 bg-surface p-4  transition-colors hover:border-line-strong"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {showGroup ? <div className="truncate text-xs font-medium text-brand-700">{event.group_name}</div> : null}
          <h3 className="mt-0.5 truncate text-base font-semibold">{event.title}</h3>
        </div>
        <EventStatusBadge status={event.status} />
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="space-y-1 text-xs text-muted">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" aria-hidden /> {formatDate(event.event_date)}
          </div>
          <div className="flex items-center gap-1.5">
            <ReceiptText className="size-3.5" aria-hidden /> {event.transaction_count} transaksi
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Money amount={event.total_amount} className="text-lg font-semibold" />
          <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
        </div>
      </div>
    </Link>
  );
}
