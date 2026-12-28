"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { loginAction, registerAction, startAction, type AuthState } from "@/lib/actions/auth";

function PasswordInput({ id, autoComplete }: { id: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name="password"
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        required
        minLength={8}
        className="pr-12"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-ink"
      >
        {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

export function LoginForm({ next, notice }: { next: string; notice?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(loginAction, null);
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      {notice && !state?.error ? <FormMessage success={notice} /> : null}
      <FormMessage error={state?.error} />
      <Field label="Email" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state?.fields?.email}
          placeholder="nama@email.com"
        />
      </Field>
      <Field label="Kata sandi" htmlFor="password">
        <PasswordInput id="password" autoComplete="current-password" />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Masuk
      </Button>
      <p className="pt-1 text-sm text-muted">
        Belum punya akun?{" "}
        <Link
          href={`/mulai${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-ink underline underline-offset-4 hover:text-brand-700"
        >
          Mulai tanpa login
        </Link>
      </p>
    </form>
  );
}

export function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(registerAction, null);

  if (state?.success) {
    return (
      <div className="rounded-lg border border-line bg-white p-5">
        <h2 className="text-[15px] font-medium">Akun dibuat, tapi belum bisa dipakai</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{state.success}</p>
        <Link href="/login" className="mt-4 inline-block text-sm font-medium text-ink underline underline-offset-4 hover:text-brand-700">
          Ke halaman masuk
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage error={state?.error} />
      <Field label="Nama panggilan" htmlFor="displayName" hint="Terlihat oleh anggota kelompok.">
        <Input
          id="displayName"
          name="displayName"
          autoComplete="nickname"
          required
          maxLength={60}
          defaultValue={state?.fields?.displayName}
          placeholder="mis. Andi"
        />
      </Field>
      <Field label="Email" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state?.fields?.email}
          placeholder="nama@email.com"
        />
      </Field>
      <Field label="Kata sandi" htmlFor="password" hint="Minimal 8 karakter.">
        <PasswordInput id="password" autoComplete="new-password" />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Buat akun
      </Button>
      <p className="pt-1 text-sm text-muted">
        Sudah punya akun?{" "}
        <Link
          href={`/login${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-ink underline underline-offset-4 hover:text-brand-700"
        >
          Masuk
        </Link>
      </p>
    </form>
  );
}

/** Mulai tanpa login: cukup nama panggilan. */
export function StartForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(startAction, null);
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage error={state?.error} />
      <Field label="Nama panggilan" htmlFor="displayName" hint="Terlihat oleh teman di kelompok yang sama.">
        <Input
          id="displayName"
          name="displayName"
          autoComplete="nickname"
          required
          maxLength={60}
          autoFocus
          defaultValue={state?.fields?.displayName}
          placeholder="mis. Andi"
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Mulai
      </Button>
    </form>
  );
}
