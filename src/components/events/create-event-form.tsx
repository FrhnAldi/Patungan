"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { createEventAction, type ActionState } from "@/lib/actions/groups";

function todayJakarta(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

const QUICK = ["Makan malam", "Nongkrong", "Liburan", "Arisan", "Belanja bulanan"];

export function CreateEventForm({
  groups,
  defaultGroupId,
}: {
  groups: { id: string; name: string }[];
  defaultGroupId?: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createEventAction, null);
  const [title, setTitle] = useState("");
  const [date] = useState(todayJakarta);

  return (
    <form action={action} className="space-y-5">
      <FormMessage error={state?.error} />
      <Field label="Kelompok" htmlFor="groupId">
        <Select id="groupId" name="groupId" defaultValue={defaultGroupId} required>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Nama kegiatan" htmlFor="title">
        <Input
          id="title"
          name="title"
          required
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="mis. Makan malam Jumat"
        />
      </Field>
      <div className="-mt-2 flex flex-wrap gap-2">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => setTitle(q)}
            className="h-9 rounded-md border border-line bg-white px-3 text-sm text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            {q}
          </button>
        ))}
      </div>
      <Field label="Tanggal" htmlFor="eventDate">
        <Input id="eventDate" name="eventDate" type="date" required defaultValue={date} />
      </Field>
      <Field label="Catatan (opsional)" htmlFor="description">
        <Textarea id="description" name="description" maxLength={500} placeholder="mis. Ulang tahun Citra" />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Buat kegiatan
      </Button>
    </form>
  );
}
