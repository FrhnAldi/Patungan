"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { createGroupAction, type ActionState } from "@/lib/actions/groups";

const SUGGESTIONS = ["Geng Kantor", "Teman Kuliah", "Keluarga", "Trip Bali 2027", "Anak Kos"];

export function CreateGroupForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(createGroupAction, null);
  const [name, setName] = useState("");
  return (
    <form action={action} className="space-y-5">
      <FormMessage error={state?.error} />
      <Field label="Nama kelompok" htmlFor="name">
        <Input
          id="name"
          name="name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="mis. Geng Kantor"
          autoFocus
        />
      </Field>
      <div className="flex flex-wrap gap-2" aria-label="Saran nama">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setName(s)}
            className="h-9 rounded-md border border-line bg-white px-3 text-sm text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            {s}
          </button>
        ))}
      </div>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Buat kelompok
      </Button>
    </form>
  );
}
