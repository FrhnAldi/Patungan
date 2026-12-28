"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { joinGroupAction, type ActionState } from "@/lib/actions/groups";

export function JoinGroupForm({ defaultCode }: { defaultCode?: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(joinGroupAction, null);
  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state?.error} />
      <Field label="Kode undangan" htmlFor="code" hint="10 karakter, mis. 4F9A1C0B2E">
        <Input
          id="code"
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          defaultValue={defaultCode}
          className="font-mono uppercase tracking-[0.2em]"
          maxLength={12}
        />
      </Field>
      <Button type="submit" variant="secondary" className="w-full" loading={pending}>
        Gabung kelompok
      </Button>
    </form>
  );
}
