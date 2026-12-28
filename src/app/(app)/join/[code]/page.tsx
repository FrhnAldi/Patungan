import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { JoinGroupForm } from "@/components/groups/join-form";
import { Card } from "@/components/ui/card";
import { createClient, requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Gabung kelompok" };

export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  await requireUser();
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).trim().toUpperCase();

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invite_preview", { p_code: code });
  const preview = (Array.isArray(data) ? data[0] : null) as
    | { group_id: string; name: string; member_count: number; already_member: boolean }
    | null;

  if (preview?.already_member) redirect(`/groups/${preview.group_id}`);

  return (
    <div className="mx-auto max-w-md pt-4">
      <p className="eyebrow">Undangan · {code}</p>
      {preview ? (
        <>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">Gabung ke {preview.name}</h1>
          <p className="mt-1.5 text-[15px] text-muted">
            Kelompok ini punya {preview.member_count} anggota. Setelah bergabung, kamu bisa ikut dicatat di
            transaksi mereka.
          </p>
        </>
      ) : (
        <>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">Kode undangan tidak ditemukan</h1>
          <p className="mt-1.5 text-[15px] text-muted">
            Kode mungkin salah ketik atau sudah diganti oleh pemilik kelompok. Periksa lalu masukkan ulang.
          </p>
        </>
      )}
      <Card className="mt-6 p-5">
        <JoinGroupForm defaultCode={code} />
      </Card>
    </div>
  );
}
