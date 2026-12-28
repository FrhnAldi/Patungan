"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import {
  AlertTriangle,
  BadgePercent,
  CirclePlus,
  HandCoins,
  Info,
  Landmark,
  QrCode,
  Receipt,
  Trash2,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Money } from "@/components/ui/misc";
import { saveTransactionAction } from "@/lib/actions/transactions";
import {
  calculateTransaction,
  SplitValidationError,
  type AdjustmentMethod,
  type AdjustmentType,
  type AllocationMode,
  type CalculationResult,
  type SplitMode,
} from "@/lib/calculations/split";
import { formatRupiah } from "@/lib/formatters";
import {
  defaultAdjustmentLabel,
  emptyItem,
  newKey,
  resolvePercentages,
  toCalculationInput,
  type CustomKind,
  type DraftAdjustment,
  type DraftItem,
  type TransactionDraft,
} from "@/lib/transactions/draft";
import { cn } from "@/lib/utils";
import { DecimalInput, MemberChips, RupiahInput, Segmented, Stepper, type MemberOption } from "./inputs";

export interface MethodOption {
  id: string;
  user_id: string;
  type: "bank" | "qris";
  label: string;
  bank_name: string | null;
  account_number: string | null;
  is_default: boolean;
}

const SPLIT_MODES: { value: SplitMode; label: string }[] = [
  { value: "by_item", label: "Per item" },
  { value: "equal", label: "Bagi rata" },
  { value: "custom", label: "Porsi manual" },
];

const ALLOCATION_MODES: { value: AllocationMode; label: string }[] = [
  { value: "equal", label: "Bagi rata" },
  { value: "custom", label: "Porsi" },
  { value: "quantity", label: "Per jumlah" },
];

const ADJ_METHODS: { value: AdjustmentMethod; label: string }[] = [
  { value: "proportional", label: "Proporsional" },
  { value: "equal", label: "Rata" },
  { value: "custom", label: "Manual" },
];

const ADJ_PRESETS: { type: AdjustmentType; label: string; percent: number | null }[] = [
  { type: "service", label: "Service", percent: 5 },
  { type: "tax", label: "Pajak (PB1)", percent: 10 },
  { type: "discount", label: "Diskon", percent: null },
  { type: "extra", label: "Biaya lain", percent: null },
];

function defaultMethodFor(methods: MethodOption[], userId: string): string | null {
  const own = methods.filter((m) => m.user_id === userId);
  return (own.find((m) => m.is_default) ?? own[0])?.id ?? null;
}

export function TransactionForm({
  eventId,
  members,
  methods,
  currentUserId,
  initial,
  isFinalized,
  cancelHref,
}: {
  eventId: string;
  members: MemberOption[];
  methods: MethodOption[];
  currentUserId: string;
  initial?: TransactionDraft;
  isFinalized?: boolean;
  cancelHref: string;
}) {
  const router = useRouter();
  const allIds = members.map((m) => m.id);
  const [draft, setDraft] = useState<TransactionDraft>(
    () =>
      initial ?? {
        eventId,
        title: "",
        location: "",
        notes: "",
        payerUserId: currentUserId,
        paymentMethodId: defaultMethodFor(methods, currentUserId),
        splitMode: "by_item",
        simple: { amount: 0, participantIds: allIds, customKind: "weight", weights: {}, amounts: {} },
        items: [emptyItem([])],
        adjustments: [],
      },
  );
  const [pending, startTransition] = useTransition();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const nameOf = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members]);
  const resolved = useMemo(() => resolvePercentages(draft), [draft]);
  const calc = useMemo<{ result?: CalculationResult; error?: string }>(() => {
    try {
      return { result: calculateTransaction(toCalculationInput(resolved)) };
    } catch (err) {
      return { error: err instanceof SplitValidationError ? err.message : "Periksa kembali isian transaksi." };
    }
  }, [resolved]);

  const update = (patch: Partial<TransactionDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const updateItem = (key: string, patch: Partial<DraftItem>) =>
    setDraft((d) => ({ ...d, items: d.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }));
  const updateAdj = (key: string, patch: Partial<DraftAdjustment>) =>
    setDraft((d) => ({ ...d, adjustments: d.adjustments.map((a) => (a.key === key ? { ...a, ...patch } : a)) }));

  const payerMethods = methods.filter((m) => m.user_id === draft.payerUserId);

  const formErrors: string[] = [];
  if (!draft.title.trim()) formErrors.push("Isi nama transaksi.");
  if (draft.splitMode === "by_item" && draft.items.some((i) => !i.name.trim())) formErrors.push("Setiap item perlu nama.");
  if (calc.error) formErrors.push(calc.error);
  else if (calc.result && calc.result.totalAmount === 0) formErrors.push("Total tagihan masih Rp0.");

  const submit = (status: "draft" | "finalized") => {
    setTouched(true);
    setSubmitError(null);
    if (formErrors.length > 0) {
      toast.error(formErrors[0]);
      return;
    }
    startTransition(async () => {
      const res = await saveTransactionAction(draft, status);
      if (res?.error) {
        setSubmitError(res.error);
        toast.error(res.error);
        return;
      }
      if (res?.id) {
        toast.success(status === "finalized" ? "Transaksi difinalisasi. Tagihan sudah dikirim." : "Draf disimpan.");
        router.push(`/transactions/${res.id}`);
        router.refresh();
      }
    });
  };

  return (
    <div className="grid gap-6 pb-28 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-0">
      <div className="space-y-5">
        {isFinalized ? (
          <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="note">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p>
              Transaksi ini sudah final. Jika nominal seseorang berubah, status pembayarannya akan direset ke
              <strong> Belum bayar</strong> agar dicek ulang. Riwayat lama tetap tersimpan.
            </p>
          </div>
        ) : null}

        {/* 1. Info */}
        <Step n={1} title="Info transaksi">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama transaksi" htmlFor="title" error={touched && !draft.title.trim() ? "Wajib diisi" : null}>
              <Input
                id="title"
                value={draft.title}
                onChange={(e) => update({ title: e.target.value })}
                placeholder="mis. Makan di Resto A"
                maxLength={100}
                aria-invalid={touched && !draft.title.trim()}
              />
            </Field>
            <Field label="Tempat (opsional)" htmlFor="location">
              <Input
                id="location"
                value={draft.location}
                onChange={(e) => update({ location: e.target.value })}
                placeholder="mis. Resto Sederhana"
                maxLength={120}
              />
            </Field>
          </div>
        </Step>

        {/* 2. Pembayar */}
        <Step n={2} title="Siapa yang membayar?" hint="Teman lain akan transfer ke orang ini.">
          <MemberChips
            label="Pembayar"
            members={members}
            selected={[draft.payerUserId]}
            single
            currentUserId={currentUserId}
            onChange={([id]) => update({ payerUserId: id, paymentMethodId: defaultMethodFor(methods, id) })}
          />
          <div className="mt-4">
            <div className="mb-2 text-sm font-medium text-ink-soft">Tujuan transfer</div>
            {payerMethods.length === 0 ? (
              <div className="flex items-start gap-3 rounded-lg border border-dashed border-line p-3 text-sm text-muted">
                <WalletCards className="mt-0.5 size-4 shrink-0" aria-hidden />
                {draft.payerUserId === currentUserId ? (
                  <span>
                    Kamu belum menyimpan rekening/QRIS.{" "}
                    <Link href="/profile/payment-methods" className="font-medium text-brand-700 underline" target="_blank">
                      Tambahkan dulu
                    </Link>{" "}
                    agar teman tahu harus transfer ke mana.
                  </span>
                ) : (
                  <span>{nameOf.get(draft.payerUserId)} belum menyimpan rekening/QRIS. Transaksi tetap bisa disimpan.</span>
                )}
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {payerMethods.map((m) => {
                  const on = draft.paymentMethodId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => update({ paymentMethodId: on ? null : m.id })}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                        on ? "border-ink bg-white ring-1 ring-ink" : "border-line bg-white hover:border-line-strong",
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-ink-soft">
                        {m.type === "qris" ? <QrCode className="size-4" aria-hidden /> : <Landmark className="size-4" aria-hidden />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{m.label}</span>
                        <span className="block truncate text-xs text-muted">
                          {m.type === "qris" ? "QRIS" : `${m.bank_name ?? ""} · ${m.account_number ?? ""}`}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </Step>

        {/* 3. Cara bagi */}
        <Step n={3} title="Bagaimana dibagi?">
          <Segmented
            label="Mode split"
            value={draft.splitMode}
            options={SPLIT_MODES}
            onChange={(v) => update({ splitMode: v })}
          />

          {draft.splitMode === "by_item" ? (
            <div className="mt-5 space-y-4">
              {draft.items.map((item, idx) => (
                <ItemEditor
                  key={item.key}
                  item={item}
                  index={idx}
                  members={members}
                  currentUserId={currentUserId}
                  allocations={calc.result?.items.find((i) => i.key === item.key)?.allocations}
                  canRemove={draft.items.length > 1}
                  onChange={(patch) => updateItem(item.key, patch)}
                  onRemove={() => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.key !== item.key) }))}
                  showErrors={touched}
                />
              ))}
              <Button
                type="button"
                variant="secondary"
                className="w-full border-2 border-dashed border-brand-200"
                icon={<CirclePlus className="size-4" aria-hidden />}
                onClick={() => setDraft((d) => ({ ...d, items: [...d.items, emptyItem([])] }))}
              >
                Tambah item
              </Button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <Field label="Total tagihan" htmlFor="simple-amount" hint="Jika pajak/service sudah termasuk, cukup isi totalnya saja.">
                <RupiahInput
                  id="simple-amount"
                  value={draft.simple.amount}
                  onValueChange={(v) => update({ simple: { ...draft.simple, amount: v } })}
                  className="h-14 text-xl font-semibold"
                />
              </Field>
              <div>
                <div className="mb-2 text-sm font-medium text-ink-soft">Dibagi ke</div>
                <MemberChips
                  label="Peserta"
                  members={members}
                  selected={draft.simple.participantIds}
                  currentUserId={currentUserId}
                  onChange={(ids) => update({ simple: { ...draft.simple, participantIds: ids } })}
                />
              </div>
              {draft.splitMode === "custom" ? (
                <CustomShares
                  kind={draft.simple.customKind}
                  onKindChange={(k) => update({ simple: { ...draft.simple, customKind: k } })}
                  participantIds={draft.simple.participantIds}
                  nameOf={nameOf}
                  weights={draft.simple.weights}
                  amounts={draft.simple.amounts}
                  total={draft.simple.amount}
                  onWeights={(w) => update({ simple: { ...draft.simple, weights: w } })}
                  onAmounts={(a) => update({ simple: { ...draft.simple, amounts: a } })}
                  allocations={calc.result?.items[0]?.allocations}
                />
              ) : null}
            </div>
          )}
        </Step>

        {/* 4. Pajak, service, diskon */}
        <Step n={4} title="Pajak, service & diskon" hint="Opsional. Default dibagi proporsional sesuai pesanan tiap orang.">
          <div className="space-y-3">
            {draft.adjustments.map((a) => (
              <AdjustmentEditor
                key={a.key}
                adj={a}
                resolvedAmount={resolved.adjustments.find((r) => r.key === a.key)?.amount ?? a.amount}
                members={members}
                nameOf={nameOf}
                onChange={(patch) => updateAdj(a.key, patch)}
                onRemove={() => setDraft((d) => ({ ...d, adjustments: d.adjustments.filter((x) => x.key !== a.key) }))}
              />
            ))}
          </div>
          <div className={cn("flex flex-wrap gap-2", draft.adjustments.length > 0 && "mt-4")}>
            {ADJ_PRESETS.map((p) => (
              <button
                key={p.type}
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    adjustments: [
                      ...d.adjustments,
                      {
                        key: newKey(),
                        type: p.type,
                        label: p.type === "tax" ? "Pajak" : defaultAdjustmentLabel(p.type),
                        amount: 0,
                        method: "proportional",
                        customShares: {},
                        percent: p.percent,
                      },
                    ],
                  }))
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-md border border-dashed border-line-strong bg-white px-3 text-sm font-medium text-ink-soft transition-colors hover:border-ink hover:text-ink"
              >
                <CirclePlus className="size-4 text-brand-600" aria-hidden /> {p.label}
              </button>
            ))}
          </div>
        </Step>

        <Step n={5} title="Catatan" hint="Opsional, terlihat oleh semua anggota.">
          <Textarea
            aria-label="Catatan"
            value={draft.notes}
            onChange={(e) => update({ notes: e.target.value })}
            maxLength={500}
            placeholder="mis. Struk difoto di grup WA"
          />
        </Step>
      </div>

      {/* Preview */}
      <aside className="lg:sticky lg:top-8 lg:self-start">
        <Preview
          calc={calc}
          payerUserId={draft.payerUserId}
          currentUserId={currentUserId}
          nameOf={nameOf}
          errors={touched ? formErrors : calc.error ? [calc.error] : []}
          submitError={submitError}
        />
        <div className="mt-4 hidden gap-3 lg:grid">
          <SubmitButtons pending={pending} isFinalized={isFinalized} onSubmit={submit} cancelHref={cancelHref} />
        </div>
      </aside>

      {/* Bar bawah mobile */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "calc(0.75rem + var(--safe-bottom))" }}
      >
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted">Total</div>
            <div className="tabular truncate text-lg font-semibold">
              {formatRupiah(calc.result?.totalAmount ?? 0)}
            </div>
          </div>
          {!isFinalized ? (
            <Button type="button" variant="outline" onClick={() => submit("draft")} disabled={pending}>
              Draf
            </Button>
          ) : null}
          <Button type="button" onClick={() => submit("finalized")} loading={pending}>
            {isFinalized ? "Simpan" : "Finalisasi"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex items-baseline gap-3">
        <span className="tabular w-5 shrink-0 font-mono text-xs text-muted">{String(n).padStart(2, "0")}</span>
        <div>
          <h2 className="text-[15px] font-medium">{title}</h2>
          {hint ? <p className="mt-0.5 text-[13px] text-muted">{hint}</p> : null}
        </div>
      </div>
      <div className="sm:pl-8">{children}</div>
    </Card>
  );
}

function ItemEditor({
  item,
  index,
  members,
  currentUserId,
  allocations,
  canRemove,
  onChange,
  onRemove,
  showErrors,
}: {
  item: DraftItem;
  index: number;
  members: MemberOption[];
  currentUserId: string;
  allocations?: Record<string, number>;
  canRemove: boolean;
  onChange: (patch: Partial<DraftItem>) => void;
  onRemove: () => void;
  showErrors: boolean;
}) {
  const lineTotal = item.quantity * item.unitPrice;
  const nameOf = new Map(members.map((m) => [m.id, m.name]));
  const qtySum = item.participantIds.reduce((s, id) => s + (item.quantities[id] ?? 0), 0);
  const nameId = `item-name-${item.key}`;

  return (
    <div className="rounded-xl border border-line bg-canvas/50 p-3.5 sm:p-4">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <label htmlFor={nameId} className="sr-only">
            Nama item {index + 1}
          </label>
          <Input
            id={nameId}
            value={item.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder={`Item ${index + 1}, mis. Nasi goreng`}
            maxLength={100}
            aria-invalid={showErrors && !item.name.trim()}
            className="font-medium"
          />
        </div>
        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Hapus item ${item.name || index + 1}`}
            className="flex size-12 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-coral-50 hover:text-coral-600"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="mt-3 grid grid-cols-[110px_1fr] gap-2 sm:grid-cols-[130px_1fr_auto] sm:items-center">
        <Stepper label="Jumlah" value={item.quantity} onChange={(q) => onChange({ quantity: q })} />
        <RupiahInput
          aria-label="Harga satuan"
          value={item.unitPrice}
          onValueChange={(v) => onChange({ unitPrice: v })}
        />
        <div className="col-span-2 text-right text-sm text-muted sm:col-span-1 sm:min-w-28">
          {item.quantity > 1 ? `${item.quantity} × ${formatRupiah(item.unitPrice)} = ` : "Total "}
          <Money amount={lineTotal} className="font-semibold text-ink" />
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-2 text-xs font-semibold text-muted">Siapa yang makan/beli?</div>
        <MemberChips
          label={`Peserta ${item.name || `item ${index + 1}`}`}
          members={members}
          selected={item.participantIds}
          currentUserId={currentUserId}
          onChange={(ids) => onChange({ participantIds: ids })}
        />
      </div>

      {item.participantIds.length > 1 || item.quantity > 1 ? (
        <div className="mt-4 space-y-3">
          <Segmented
            label="Cara bagi item"
            size="sm"
            value={item.allocationMode}
            options={ALLOCATION_MODES}
            onChange={(v) => onChange({ allocationMode: v })}
          />
          {item.allocationMode === "custom" ? (
            <CustomShares
              kind={item.customKind}
              onKindChange={(k) => onChange({ customKind: k })}
              participantIds={item.participantIds}
              nameOf={nameOf}
              weights={item.weights}
              amounts={item.amounts}
              total={lineTotal}
              onWeights={(w) => onChange({ weights: w })}
              onAmounts={(a) => onChange({ amounts: a })}
              allocations={allocations}
            />
          ) : null}
          {item.allocationMode === "quantity" ? (
            <div className="space-y-2">
              {item.participantIds.map((id) => (
                <ShareRow key={id} id={id} name={nameOf.get(id) ?? ""} amount={allocations?.[id]}>
                  <DecimalInput
                    aria-label={`Jumlah porsi ${nameOf.get(id)}`}
                    value={item.quantities[id]}
                    onValueChange={(v) => onChange({ quantities: { ...item.quantities, [id]: v } })}
                    suffix="pcs"
                  />
                </ShareRow>
              ))}
              <p className={cn("text-xs", Math.abs(qtySum - item.quantity) < 0.0001 ? "text-muted" : "font-medium text-coral-700")}>
                Terisi {String(qtySum).replace(".", ",")} dari {item.quantity} porsi
              </p>
            </div>
          ) : null}
          {item.allocationMode === "equal" && allocations && item.participantIds.length > 1 ? (
            <p className="text-xs text-muted">
              Masing-masing ±{formatRupiah(Math.floor(lineTotal / item.participantIds.length))}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ShareRow({ id, name, amount, children }: { id: string; name: string; amount?: number; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_110px_auto] items-center gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar id={id} name={name} size="xs" />
        <span className="truncate text-sm font-medium">{name}</span>
      </div>
      {children}
      <Money amount={amount ?? 0} className="w-24 text-right text-sm font-semibold text-ink-soft" />
    </div>
  );
}

function CustomShares({
  kind,
  onKindChange,
  participantIds,
  nameOf,
  weights,
  amounts,
  total,
  onWeights,
  onAmounts,
  allocations,
}: {
  kind: CustomKind;
  onKindChange: (k: CustomKind) => void;
  participantIds: string[];
  nameOf: Map<string, string>;
  weights: Record<string, number>;
  amounts: Record<string, number>;
  total: number;
  onWeights: (w: Record<string, number>) => void;
  onAmounts: (a: Record<string, number>) => void;
  allocations?: Record<string, number>;
}) {
  const amountSum = participantIds.reduce((s, id) => s + (amounts[id] ?? 0), 0);
  return (
    <div className="space-y-2 rounded-lg bg-surface p-3 ring-1 ring-line">
      <Segmented
        label="Jenis porsi"
        size="sm"
        value={kind}
        onChange={onKindChange}
        options={[
          { value: "weight", label: "Bobot / persen" },
          { value: "amount", label: "Nominal" },
        ]}
      />
      <p className="text-xs text-muted">
        {kind === "weight"
          ? "Contoh: 2 : 1 : 1, atau 50 : 30 : 20. Kosong berarti bobot 1."
          : "Isi nominal tiap orang; jumlahnya harus sama dengan total."}
      </p>
      {participantIds.map((id) => (
        <ShareRow key={`${kind}-${id}`} id={id} name={nameOf.get(id) ?? ""} amount={allocations?.[id]}>
          {kind === "weight" ? (
            <DecimalInput
              aria-label={`Bobot ${nameOf.get(id)}`}
              value={weights[id]}
              placeholder="1"
              onValueChange={(v) => onWeights({ ...weights, [id]: v })}
            />
          ) : (
            <RupiahInput
              aria-label={`Nominal ${nameOf.get(id)}`}
              value={amounts[id] ?? 0}
              onValueChange={(v) => onAmounts({ ...amounts, [id]: v })}
              className="h-11 pl-9 text-sm"
            />
          )}
        </ShareRow>
      ))}
      {kind === "amount" ? (
        <p className={cn("text-xs", amountSum === total ? "text-muted" : "font-medium text-coral-700")}>
          Terisi {formatRupiah(amountSum)} dari {formatRupiah(total)}
          {amountSum !== total ? ` (selisih ${formatRupiah(Math.abs(total - amountSum))})` : ""}
        </p>
      ) : null}
    </div>
  );
}

function AdjustmentEditor({
  adj,
  resolvedAmount,
  members,
  nameOf,
  onChange,
  onRemove,
}: {
  adj: DraftAdjustment;
  resolvedAmount: number;
  members: MemberOption[];
  nameOf: Map<string, string>;
  onChange: (patch: Partial<DraftAdjustment>) => void;
  onRemove: () => void;
}) {
  const usePercent = adj.percent != null;
  const isDiscount = adj.type === "discount";
  const customSum = Object.values(adj.customShares).reduce((s, v) => s + v, 0);
  const Icon = isDiscount ? BadgePercent : adj.type === "extra" ? HandCoins : Receipt;

  return (
    <div className={cn("rounded-xl border p-3.5", isDiscount ? "border-brand-200 bg-brand-50/40" : "border-line bg-canvas/50")}>
      <div className="flex items-center gap-2">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", isDiscount ? "border border-brand-200 bg-brand-50 text-brand-700" : "border border-line bg-canvas text-ink-soft")}>
          <Icon className="size-4" aria-hidden />
        </span>
        <Input
          aria-label="Nama biaya"
          value={adj.label}
          onChange={(e) => onChange({ label: e.target.value })}
          maxLength={60}
          className="h-11 flex-1 font-medium"
        />
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Hapus ${adj.label}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-coral-50 hover:text-coral-600"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-[88px_1fr] gap-2">
        <Segmented
          label="Satuan"
          size="sm"
          value={usePercent ? "pct" : "rp"}
          onChange={(v) => onChange(v === "pct" ? { percent: adj.percent ?? 10 } : { percent: null, amount: resolvedAmount })}
          options={[
            { value: "rp", label: "Rp" },
            { value: "pct", label: "%" },
          ]}
        />
        {usePercent ? (
          <div className="grid grid-cols-[1fr_auto] items-center gap-2">
            <DecimalInput
              key="pct"
              aria-label={`Persen ${adj.label}`}
              value={adj.percent}
              onValueChange={(v) => onChange({ percent: Math.min(100, v) })}
              suffix="%"
            />
            <Money amount={resolvedAmount} className="min-w-20 text-right text-sm font-semibold" />
          </div>
        ) : (
          <RupiahInput
            aria-label={`Nominal ${adj.label}`}
            value={adj.amount}
            onValueChange={(v) => onChange({ amount: v })}
            className="h-11"
          />
        )}
      </div>
      <div className="mt-3">
        <div className="mb-1.5 flex items-center gap-1 text-xs font-medium text-muted">
          <Info className="size-3.5" aria-hidden /> Cara dibagi
        </div>
        <Segmented
          label={`Cara bagi ${adj.label}`}
          size="sm"
          value={adj.method}
          onChange={(v) => onChange({ method: v })}
          options={ADJ_METHODS}
        />
      </div>
      {adj.method === "custom" ? (
        <div className="mt-3 space-y-2">
          {members.map((m) => (
            <ShareRow key={m.id} id={m.id} name={nameOf.get(m.id) ?? ""} amount={adj.customShares[m.id] ?? 0}>
              <RupiahInput
                aria-label={`${adj.label} untuk ${m.name}`}
                value={adj.customShares[m.id] ?? 0}
                onValueChange={(v) => onChange({ customShares: { ...adj.customShares, [m.id]: v } })}
                className="h-11 pl-9 text-sm"
              />
            </ShareRow>
          ))}
          <p className={cn("text-xs", customSum === resolvedAmount ? "text-muted" : "font-medium text-coral-700")}>
            Terisi {formatRupiah(customSum)} dari {formatRupiah(resolvedAmount)}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Preview({
  calc,
  payerUserId,
  currentUserId,
  nameOf,
  errors,
  submitError,
}: {
  calc: { result?: CalculationResult; error?: string };
  payerUserId: string;
  currentUserId: string;
  nameOf: Map<string, string>;
  errors: string[];
  submitError: string | null;
}) {
  const r = calc.result;
  const payerName = payerUserId === currentUserId ? "kamu" : (nameOf.get(payerUserId) ?? "pembayar");
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
      <div className="border-b border-line px-5 py-4">
        <div className="text-[13px] text-muted">Total tagihan</div>
        <div className="tabular mt-1.5 text-[28px] font-semibold leading-none tracking-[-0.025em]">
          {formatRupiah(r?.totalAmount ?? 0)}
        </div>
        <div className="mt-1.5 text-[13px] text-muted">Dibayar {payerName}</div>
      </div>

      <div className="space-y-1.5 border-b border-line bg-canvas/60 px-5 py-3.5 text-sm">
        <Row label="Subtotal item" value={r?.subtotal ?? 0} />
        {r && r.serviceAmount > 0 ? <Row label="Service" value={r.serviceAmount} /> : null}
        {r && r.taxAmount > 0 ? <Row label="Pajak" value={r.taxAmount} /> : null}
        {r && r.extraAmount > 0 ? <Row label="Biaya lain" value={r.extraAmount} /> : null}
        {r && r.discountAmount > 0 ? <Row label="Diskon" value={-r.discountAmount} positive /> : null}
      </div>

      <div className="px-5 py-4" aria-live="polite">
        {errors.length > 0 || submitError ? (
          <div role="alert" className="mb-3 space-y-1 rounded-lg bg-coral-50 p-3 text-sm font-medium text-coral-700">
            {submitError ? <p>{submitError}</p> : null}
            {errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </div>
        ) : null}
        {r && r.shares.length > 0 ? (
          <ul className="space-y-2.5">
            {r.shares.map((s) => {
              const isPayer = s.userId === payerUserId;
              return (
                <li key={s.userId} className="flex items-center gap-3">
                  <Avatar id={s.userId} name={nameOf.get(s.userId) ?? "?"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {nameOf.get(s.userId)}
                      {s.userId === currentUserId ? <span className="font-medium text-muted"> (kamu)</span> : null}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {isPayer ? "Pembayar · bagian sendiri" : `Transfer ke ${payerName}`}
                      {s.adjustmentTotal !== 0
                        ? ` · ${s.adjustmentTotal > 0 ? "+" : "−"}${formatRupiah(Math.abs(s.adjustmentTotal))} biaya`
                        : ""}
                    </div>
                  </div>
                  <Money
                    amount={s.totalOwed}
                    className={cn("text-sm font-medium", isPayer ? "text-muted" : "text-ink")}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Pilih peserta dan isi harga untuk melihat bagian tiap orang.</p>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, positive }: { label: string; value: number; positive?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted">{label}</span>
      <span className={cn("tabular font-medium", positive && "text-brand-700")}>
        {value < 0 ? `−${formatRupiah(-value)}` : formatRupiah(value)}
      </span>
    </div>
  );
}

function SubmitButtons({
  pending,
  isFinalized,
  onSubmit,
  cancelHref,
}: {
  pending: boolean;
  isFinalized?: boolean;
  onSubmit: (s: "draft" | "finalized") => void;
  cancelHref: string;
}) {
  return (
    <>
      <Button type="button" size="lg" onClick={() => onSubmit("finalized")} loading={pending}>
        {isFinalized ? "Simpan perubahan" : "Finalisasi & kirim tagihan"}
      </Button>
      {!isFinalized ? (
        <Button type="button" variant="outline" onClick={() => onSubmit("draft")} disabled={pending}>
          Simpan sebagai draf
        </Button>
      ) : null}
      <Link href={cancelHref} className="py-2 text-center text-sm font-medium text-muted hover:text-ink">
        Batal
      </Link>
    </>
  );
}
