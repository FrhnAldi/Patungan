"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { updateProfileAction, type MethodState } from "@/lib/actions/payment-methods";

export function ProfileForm({ defaultName }: { defaultName: string }) {
  const [state, action, pending] = useActionState<MethodState, FormData>(updateProfileAction, null);
  useEffect(() => {
    if (state?.ok) toast.success(state.message ?? "Tersimpan");
  }, [state]);
  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state?.error} />
      <Field label="Nama panggilan" htmlFor="displayName" hint="Terlihat oleh teman di kelompok.">
        <Input id="displayName" name="displayName" defaultValue={defaultName} required maxLength={60} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          Simpan
        </Button>
      </div>
    </form>
  );
}
