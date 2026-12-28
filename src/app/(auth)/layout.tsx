import { Logo } from "@/components/layout/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="mx-auto w-full max-w-5xl px-5 pt-6 sm:px-8 sm:pt-8">
        <Logo />
      </header>
      <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-12 sm:items-center sm:pt-0">
        <div className="w-full max-w-[380px]">{children}</div>
      </main>
      <footer className="mx-auto w-full max-w-5xl px-5 pb-6 text-[13px] text-muted sm:px-8">
        Patungan hanya mencatat pembagian dan status bayar. Tidak ada uang yang dipindahkan lewat aplikasi ini.
      </footer>
    </div>
  );
}
