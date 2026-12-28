"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ImageUp } from "lucide-react";
import { toast } from "sonner";
import { Segmented } from "@/components/transactions/inputs";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { addBankMethodAction, addQrisMethodAction, type MethodState } from "@/lib/actions/payment-methods";
import { createClient } from "@/lib/supabase/client";

const BANKS = ["BCA", "BRI", "BNI", "Mandiri", "BSI", "CIMB Niaga", "Jago", "SeaBank", "GoPay", "OVO", "DANA", "ShopeePay"];
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

function DefaultCheckbox({ name, checked, onChange }: { name?: string; checked?: boolean; onChange?: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="size-5 rounded accent-brand-600"
      />
      Jadikan metode utama
    </label>
  );
}

function BankForm() {
  const [state, action, pending] = useActionState<MethodState, FormData>(addBankMethodAction, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [bank, setBank] = useState("");

  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message ?? "Tersimpan");
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-4">
      <FormMessage error={state?.error} />
      <Field label="Bank / e-wallet" htmlFor="bankName">
        <Input
          id="bankName"
          name="bankName"
          list="bank-list"
          required
          value={bank}
          onChange={(e) => setBank(e.target.value)}
          placeholder="mis. BCA"
          maxLength={60}
        />
        <datalist id="bank-list">
          {BANKS.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </Field>
      <Field label="Nomor rekening / nomor HP e-wallet" htmlFor="accountNumber">
        <Input
          id="accountNumber"
          name="accountNumber"
          inputMode="numeric"
          required
          maxLength={40}
          placeholder="1234567890"
          className="tabular"
        />
      </Field>
      <Field label="Nama pemilik" htmlFor="accountName">
        <Input id="accountName" name="accountName" required maxLength={100} placeholder="Sesuai buku tabungan" />
      </Field>
      <Field label="Label (opsional)" htmlFor="label" hint="Jika kosong, memakai nama bank.">
        <Input id="label" name="label" maxLength={60} placeholder="mis. BCA pribadi" />
      </Field>
      <DefaultCheckbox name="isDefault" />
      <Button type="submit" className="w-full" loading={pending}>
        Simpan rekening
      </Button>
    </form>
  );
}

function QrisForm({ userId }: { userId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [accountName, setAccountName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  // Bebaskan blob URL pratinjau saat diganti atau komponen dilepas.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const selectFile = (f: File | null) => {
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  };

  const pick = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (!TYPES.includes(f.type)) return setError("Format harus PNG, JPG, atau WEBP.");
    if (f.size > MAX_BYTES) return setError("Ukuran maksimal 2 MB.");
    selectFile(f);
  };

  const submit = () => {
    setError(null);
    if (!label.trim()) return setError("Label wajib diisi, mis. GoPay QRIS.");
    if (!file) return setError("Pilih gambar QRIS terlebih dahulu.");
    startTransition(async () => {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${userId}/${crypto.randomUUID()}.${ext}`;
      const supabase = createClient();
      const { error: upErr } = await supabase.storage.from("qris").upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (upErr) {
        setError(`Gagal mengunggah: ${upErr.message}`);
        return;
      }
      const res = await addQrisMethodAction({ label: label.trim(), accountName: accountName.trim(), isDefault, path });
      if (res?.error) {
        setError(res.error);
        return;
      }
      toast.success(res?.message ?? "QRIS disimpan");
      selectFile(null);
      setLabel("");
      setAccountName("");
      setIsDefault(false);
      if (inputRef.current) inputRef.current.value = "";
    });
  };

  return (
    <div className="space-y-4">
      <FormMessage error={error} />
      <div>
        <span className="mb-1.5 block text-sm font-medium text-ink-soft">Gambar QRIS</span>
        <label
          className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-canvas/60 p-4 text-center transition-colors hover:border-brand-300 focus-within:border-brand-500"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- pratinjau lokal (blob URL)
            <img src={preview} alt="Pratinjau QRIS" className="max-h-48 rounded-lg object-contain" />
          ) : (
            <>
              <ImageUp className="size-8 text-brand-600" aria-hidden />
              <span className="text-sm font-medium">Pilih atau seret gambar</span>
              <span className="text-xs text-muted">PNG, JPG, WEBP · maks 2 MB</span>
            </>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={TYPES.join(",")}
            className="sr-only"
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </label>
      </div>
      <Field label="Label" htmlFor="qris-label">
        <Input id="qris-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="mis. GoPay QRIS" />
      </Field>
      <Field label="Nama pemilik (opsional)" htmlFor="qris-name">
        <Input id="qris-name" value={accountName} onChange={(e) => setAccountName(e.target.value)} maxLength={100} />
      </Field>
      <DefaultCheckbox checked={isDefault} onChange={setIsDefault} />
      <Button type="button" className="w-full" onClick={submit} loading={pending}>
        Unggah & simpan QRIS
      </Button>
    </div>
  );
}

export function AddMethodForms({ userId }: { userId: string }) {
  const [kind, setKind] = useState<"bank" | "qris">("bank");
  return (
    <div className="space-y-5">
      <Segmented
        label="Jenis metode"
        value={kind}
        onChange={setKind}
        options={[
          { value: "bank", label: "Rekening / e-wallet" },
          { value: "qris", label: "QRIS" },
        ]}
      />
      {kind === "bank" ? <BankForm /> : <QrisForm userId={userId} />}
    </div>
  );
}
