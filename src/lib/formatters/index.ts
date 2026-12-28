const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Format integer rupiah menjadi `Rp120.000`. */
export function formatRupiah(amount: number): string {
  // Intl menghasilkan "Rp 120.000" (dengan spasi non-breaking); spesifikasi meminta "Rp120.000".
  return rupiahFormatter.format(amount).replace(/\s/g, "");
}

/** Angka dengan pemisah ribuan tanpa prefix, untuk input. */
export function formatThousands(amount: number): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(amount);
}

/** Ubah teks input ("120.000", "Rp 120.000") menjadi integer rupiah. */
export function parseRupiah(input: string): number {
  const digits = input.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : Number.MAX_SAFE_INTEGER;
}

export function formatDate(value: string | Date, opts?: Intl.DateTimeFormatOptions): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("id-ID", opts ?? { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function formatDateTime(value: string | Date): string {
  return formatDate(value, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Nada avatar deterministik — diredam agar tidak ramai. */
const AVATAR_TONES = [
  "bg-[#e3ebe6] text-[#2b4d40]",
  "bg-[#e6e8ee] text-[#363d52]",
  "bg-[#efe8dc] text-[#5a4527]",
  "bg-[#efe3df] text-[#6a3a2e]",
  "bg-[#e9e5ee] text-[#4a3d5c]",
  "bg-[#e4e9e9] text-[#2f4a4b]",
];

export function avatarTone(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}
