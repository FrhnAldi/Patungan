import { Logo } from "@/components/layout/brand";
import { LinkButton } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <Logo />
      <p className="eyebrow mt-12">404</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">Halaman tidak ditemukan</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Tautannya mungkin salah, datanya sudah dihapus, atau kamu bukan anggota kelompok terkait.
      </p>
      <div>
        <LinkButton href="/dashboard" variant="outline" className="mt-6">
          Ke beranda
        </LinkButton>
      </div>
    </main>
  );
}
