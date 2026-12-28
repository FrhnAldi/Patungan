"use client";

import { Check, Minus, Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { Avatar } from "@/components/ui/avatar";
import { inputClass } from "@/components/ui/form";
import { formatThousands, parseRupiah } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export interface MemberOption {
  id: string;
  name: string;
}

/** Input rupiah dengan pemisah ribuan; nilai selalu integer. */
export function RupiahInput({
  value,
  onValueChange,
  className,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: number;
  onValueChange: (value: number) => void;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted">
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className={cn(inputClass, "tabular pl-10", className)}
        value={value === 0 ? "" : formatThousands(value)}
        placeholder="0"
        onChange={(e) => onValueChange(parseRupiah(e.target.value))}
        onFocus={(e) => e.currentTarget.select()}
        {...props}
      />
    </div>
  );
}

/** Input angka desimal kecil (bobot, porsi, persen). */
export function DecimalInput({
  value,
  onValueChange,
  className,
  suffix,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: number | null | undefined;
  onValueChange: (value: number) => void;
  suffix?: string;
}) {
  return (
    <div className="relative">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={cn(inputClass, "tabular h-11", suffix && "pr-9", className)}
        defaultValue={value == null ? "" : String(value).replace(".", ",")}
        onChange={(e) => {
          const n = Number(e.target.value.replace(",", ".").replace(/[^0-9.]/g, ""));
          onValueChange(Number.isFinite(n) ? n : 0);
        }}
        onFocus={(e) => e.currentTarget.select()}
        {...props}
      />
      {suffix ? (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted">
          {suffix}
        </span>
      ) : null}
    </div>
  );
}

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 999,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  return (
    <div className="flex h-12 items-center rounded-lg border border-line bg-surface" role="group" aria-label={label}>
      <button
        type="button"
        aria-label="Kurangi"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="flex size-11 items-center justify-center rounded-l-xl text-ink-soft hover:bg-canvas disabled:opacity-30"
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        className="tabular h-full w-10 min-w-0 flex-1 bg-transparent text-center text-base font-semibold focus:outline-none"
        value={value}
        onChange={(e) => {
          const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
          onChange(Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min);
        }}
        onFocus={(e) => e.currentTarget.select()}
      />
      <button
        type="button"
        aria-label="Tambah"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="flex size-11 items-center justify-center rounded-r-xl text-ink-soft hover:bg-canvas disabled:opacity-30"
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** Pilihan anggota berupa chip yang bisa di-toggle. */
export function MemberChips({
  members,
  selected,
  onChange,
  currentUserId,
  single,
  label,
}: {
  members: MemberOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  currentUserId: string;
  single?: boolean;
  label: string;
}) {
  const allSelected = !single && members.every((m) => selected.includes(m.id));
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {!single && members.length > 2 ? (
        <button
          type="button"
          onClick={() => onChange(allSelected ? [] : members.map((m) => m.id))}
          aria-pressed={allSelected}
          className={cn(
            "h-10 rounded-md border px-3 text-sm font-medium transition-colors",
            allSelected ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-soft hover:border-line-strong",
          )}
        >
          Semua
        </button>
      ) : null}
      {members.map((m) => {
        const on = selected.includes(m.id);
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={on}
            onClick={() => {
              if (single) onChange([m.id]);
              else onChange(on ? selected.filter((id) => id !== m.id) : [...selected, m.id]);
            }}
            className={cn(
              "flex h-10 items-center gap-2 rounded-md border py-1 pl-1 pr-3 text-sm transition-[background-color,border-color,color] duration-150",
              on
                ? "border-ink bg-white font-medium text-ink ring-1 ring-ink"
                : "border-line bg-white text-ink-soft hover:border-line-strong",
            )}
          >
            <Avatar id={m.id} name={m.name} size="sm" />
            {m.id === currentUserId ? `${m.name} (kamu)` : m.name}
            {on ? <Check className="size-3.5 text-ink" strokeWidth={2.5} aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-0.5 rounded-lg border border-line bg-canvas p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md px-2 font-medium transition-[background-color,color,box-shadow] duration-150",
            size === "sm" ? "h-9 text-xs" : "h-10 text-sm",
            value === o.value ? "bg-white text-ink shadow-[0_1px_2px_rgb(27_27_24/0.08)] ring-1 ring-line" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
