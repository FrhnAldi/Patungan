# Patungan — Split Bill

Aplikasi web (PWA) untuk split bill bersama teman. Satu atau beberapa orang membayar duluan, aplikasi
menghitung bagian tiap anggota sampai rupiah terakhir, lalu menunjukkan **siapa harus transfer berapa ke siapa**
beserta rekening/QRIS pembayar. Status pembayaran dicatat manual: *Belum bayar → Menunggu konfirmasi → Lunas*.

> Aplikasi hanya menghitung dan mencatat. Tidak memindahkan uang, tidak mengakses rekening bank, dan tidak
> memverifikasi transfer secara otomatis.

## Fitur

- Langsung pakai tanpa login: cukup isi nama (akun anonim Supabase Auth). Masuk dengan email tetap tersedia.
- Kelompok + undangan lewat tautan atau kode.
- Kegiatan berisi banyak transaksi; **tiap transaksi punya pembayar sendiri**.
- Mode split: **bagi rata**, **per item**, dan **porsi manual** (bobot 2:1:1, persen 50:30:20, atau nominal).
- Item dengan kuantitas, item dibagi bersama, dan pembagian **per jumlah porsi** (mis. 10 tusuk sate 5/3/2).
- Pajak, service, diskon, dan biaya lain — input Rp atau %; dialokasikan proporsional, rata, atau manual.
- Preview tagihan per orang secara langsung saat mengisi form.
- Rekening bank/e-wallet dan gambar QRIS (bucket privat + signed URL).
- Lapor transfer, konfirmasi lunas, tolak, dan batalkan konfirmasi — semua tercatat di log audit.
- **Bayar bersih (saling potong)** per kegiatan: jika Budi berutang Rp35.000 ke Andi dan Andi berutang
  Rp15.000 ke Budi, Budi cukup transfer Rp20.000. Setelah Andi mengonfirmasi, semua tagihan terkait lunas
  sekaligus. Tagihan per transaksi tetap bisa dibayar satu per satu.
- Edit transaksi final menghitung ulang bagian & tagihan secara atomik; tagihan yang nominalnya berubah
  direset ke *Belum bayar* dengan jejak audit.
- Tampilan mobile-first (navigasi bawah di HP, sidebar di desktop) dan bisa dipasang ke layar utama (PWA).

## Teknologi

Next.js 16 (App Router, Server Actions) · TypeScript strict · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage,
RLS) · Zod · Vitest · PGlite (uji SQL lokal).

## Struktur folder

```text
src/
  app/
    (auth)/login, register        Halaman masuk & daftar
    (app)/dashboard, groups, events, transactions, settlements, profile, settings, join
    auth/callback, auth/signout   Konfirmasi email & keluar
    icons/[name], icon, apple-icon, manifest.ts, offline   PWA
  components/                     UI kit, form transaksi, kartu tagihan, dll.
  lib/
    calculations/                 Mesin kalkulasi murni (integer rupiah, tanpa UI)
    transactions/                 Model draf form ↔ payload RPC
    actions/                      Server actions
    data/                         Query server (dengan RLS)
    supabase/                     Klien browser/server/proxy
    validations/                  Skema Zod
  proxy.ts                        Penyegaran sesi + proteksi halaman
supabase/migrations/              Skema, constraint, RLS, RPC, storage policy
tests/unit/                       Uji kalkulasi split
tests/integration/                Uji migration SQL + RLS + RPC di PGlite
public/sw.js                      Service worker (hanya aset statis)
```

## Menjalankan secara lokal

Prasyarat: Node.js LTS (≥ 20), akun Supabase (gratis).

### 1. Siapkan Supabase

1. Buat project baru di [supabase.com](https://supabase.com).
2. Buka **SQL Editor → New query**, tempel seluruh isi
   [`supabase/migrations/20261228000000_init.sql`](supabase/migrations/20261228000000_init.sql), lalu **Run**.
   Ini membuat tabel, constraint, RLS, fungsi RPC, dan bucket privat `qris`.
   Setelah itu jalankan juga
   [`supabase/migrations/20261228000100_grants.sql`](supabase/migrations/20261228000100_grants.sql)
   (hak akses tabel untuk role `authenticated`). Tanpa file ini, query gagal dengan error `42501 permission denied`.
   Lalu jalankan
   [`supabase/migrations/20261229000000_net_settlements.sql`](supabase/migrations/20261229000000_net_settlements.sql)
   (fitur bayar bersih). Jalankan semua file migration sesuai urutan nama file.
3. Buka **Authentication → URL Configuration**:
   - *Site URL*: `http://localhost:3000`
   - *Redirect URLs*: tambahkan `http://localhost:3000/auth/callback`
4. **Authentication → Sign In / Providers**: nyalakan **Allow anonymous sign-ins**. Aplikasi dipakai tanpa
   login: pengunjung cukup mengisi nama panggilan di `/mulai`, lalu Supabase membuat akun anonim untuknya
   (tetap memakai Supabase Auth, sehingga RLS bekerja seperti biasa). Akun anonim tersimpan di cookie browser;
   jika cookie dihapus, akses ke kelompok lama hilang.
5. (Untuk login email yang opsional) di **Email**, matikan *Confirm email* agar akun email langsung aktif.
   Pengaturan ini hanya bisa diubah dari dashboard Supabase, bukan dari kode.
6. Salin **Project URL** dan **anon / publishable key** dari **Project Settings → API**.

### 2. Konfigurasi environment

```bash
cp .env.example .env.local
```

Isi `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
```

Jangan pernah memasukkan `service_role` key. Aplikasi tidak membutuhkannya.

### 3. Jalankan

```bash
npm install
npm run dev
```

Buka <http://localhost:3000>. Jika env belum diisi, aplikasi menampilkan halaman `/setup` berisi petunjuk.

### Mencoba dari HP di jaringan Wi-Fi yang sama

```bash
npm run dev -- -H 0.0.0.0
```

Buka `http://<IP-laptop>:3000` dari HP. Tambahkan juga `http://<IP-laptop>:3000/auth/callback` ke Redirect URLs.
Fitur install PWA dan service worker membutuhkan HTTPS (atau `localhost`), jadi uji instalasi setelah deploy.

## Skrip

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run build` / `npm start` | Build & jalankan mode produksi |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate tipe rute + `tsc --noEmit` |
| `npm test` | Semua test (unit + database) |
| `npm run test:unit` | Uji mesin kalkulasi |
| `npm run test:db` | Uji migration SQL, RLS, dan RPC di PGlite (tanpa Supabase) |
| `npm run check` | Lint + typecheck + test |

### Cakupan test

`tests/unit/split.test.ts` — semua kasus kalkulasi di spesifikasi: split rata dengan sisa rupiah, item satu orang,
item berbeda, item bersama, bobot 2:1:1 dan 50:30:20, nominal manual, kuantitas, pajak/service proporsional,
diskon, biaya manual & rata, dua pembayar dalam satu kegiatan, pembayar tidak berutang ke diri sendiri, anggota
non-peserta tidak terbebani, dan uji acak 300 kombinasi bahwa total bagian = total tagihan.

`tests/integration/db.test.ts` — menjalankan migration asli di PostgreSQL (PGlite/WASM) dengan stub skema
`auth`/`storage`, lalu menguji: orang luar tidak bisa membaca transaksi/rekening/tagihan (#13), anggota tidak bisa
mengubah settlement orang lain (#14), total `member_shares` = `total_amount` (#15), edit transaksi final menghitung
ulang secara atomik dan rollback saat gagal (#16), validasi peserta & pemilik rekening, audit log, dan policy
storage QRIS.

## Uji manual yang disarankan (2–3 akun)

1. Akun A: daftar → buat kelompok → salin tautan undangan.
2. Akun B (browser lain / mode incognito): daftar → buka tautan undangan → gabung.
3. Akun A: tambahkan rekening di **Profil → Rekening & QRIS** → buat kegiatan → tambah transaksi
   *Per item* dengan pajak 10% → **Finalisasi**.
4. Akun B: buka **Tagihan** → lihat nominal & rekening A → **Saya sudah transfer**.
5. Akun A: badge di menu Tagihan muncul → **Konfirmasi lunas**.
6. Akun B: buat transaksi kedua di kegiatan yang sama dengan B sebagai pembayar → cek halaman kegiatan
   menampilkan "Transfer ke A" dan "Transfer ke B" secara terpisah.
7. Akun C yang **bukan** anggota: buka URL transaksi milik A → harus muncul "Halaman tidak ditemukan".

## Deploy (Vercel Hobby)

1. Push repo ke GitHub, lalu *Import Project* di Vercel.
2. Isi environment variables `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Setelah deploy, di Supabase ubah *Site URL* ke domain Vercel dan tambahkan
   `https://<domain>.vercel.app/auth/callback` ke Redirect URLs.
4. Buka dari HP → **Tambahkan ke layar utama** (Android: menu ⋮ → *Instal aplikasi*; iPhone: Bagikan →
   *Tambah ke Layar Utama*).

Paket gratis Vercel dan Supabase punya batas kuota (database, storage, bandwidth, email) dan kebijakannya bisa
berubah. Project Supabase gratis juga dapat dijeda bila lama tidak dipakai. Pantau kuota dan backup data penting
secara berkala (Supabase → Database → Backups, atau `pg_dump`).

## Keamanan & privasi

- RLS aktif di semua tabel; akses berdasarkan keanggotaan kelompok.
- Transaksi, item, bagian, dan settlement **hanya bisa ditulis lewat RPC** yang memvalidasi hak akses,
  keanggotaan peserta, pemilik rekening, dan jumlah alokasi. Perhitungan dilakukan ulang di server sebelum disimpan.
- Status pembayaran hanya bisa diubah oleh pihak yang berhak (debitur melapor, penerima mengonfirmasi/menolak).
- QRIS disimpan di bucket privat `qris/<user_id>/...`; hanya pemilik dan teman sekelompok yang bisa melihat
  lewat signed URL berumur 1 jam.
- Service worker hanya meng-cache aset statis; halaman dan data keuangan tidak pernah di-cache. Halaman privat
  dikirim dengan `Cache-Control: private, no-store`.
- Tidak ada analytics pihak ketiga. Aplikasi tidak pernah meminta PIN, password bank, OTP, atau data kartu.

## Asumsi & keputusan desain

- **Nama aplikasi**: "Patungan" (ubah di `APP_NAME` pada `src/lib/utils.ts` dan `src/app/manifest.ts`).
- **Mode split** `equal`/`custom` disimpan sebagai satu item "Total tagihan" agar semua mode memakai mesin
  kalkulasi yang sama.
- **Pajak dalam %** dihitung dari subtotal + service (umumnya PB1 dikenakan setelah service). Persentase hanya
  bantuan input; yang disimpan adalah nominal rupiah.
- **Pembulatan**: sisa rupiah dibagikan ke peserta dengan sisa pecahan terbesar, seri diurutkan berdasarkan
  `user_id` (deterministik). Total bagian selalu sama persis dengan total tagihan.
- **Penyesuaian biaya**: tabel `transaction_adjustments` adalah sumber kebenaran; kolom `tax_amount` dkk. di
  `transactions` adalah ringkasan yang ditulis ulang secara atomik oleh RPC.
- **Peserta kegiatan**: semua anggota kelompok bisa dipilih di setiap transaksi (tidak ada daftar peserta
  terpisah per kegiatan).
- **Hak edit transaksi**: pembuat, pembayar, atau owner kelompok. Transaksi final tidak bisa kembali menjadi draf.
- **Draf** tidak membuat tagihan transfer; tagihan dibuat saat **Finalisasi**.
- **Pembayar bisa menandai lunas langsung** (mis. dibayar tunai) tanpa menunggu laporan dari debitur.
- **Tidak ada netting** utang antaranggota; setiap tagihan mengarah ke pembayar transaksi asalnya.
- **Keluar kelompok** hanya bisa jika semua tagihan yang melibatkan pengguna di kelompok itu sudah lunas. Owner
  tidak bisa keluar, tetapi bisa menghapus kelompok (riwayat status pembayaran tetap ada di `settlement_events`).
- **Hapus akun** belum tersedia dari aplikasi karena membutuhkan service role key; hapus lewat dashboard Supabase
  (Authentication → Users) bila diperlukan.
- React Hook Form tidak dipakai; form transaksi memakai state React biasa + validasi Zod di server, karena
  preview langsung membutuhkan seluruh state form di satu tempat.

## Sistem desain

- Netral hangat sebagai dasar (`canvas` #f7f6f2, `ink` #1b1b18). Tombol utama berwarna `ink`, bukan warna merek.
- Satu aksen hijau redup (`brand-*`) untuk status lunas/diterima, coral redup untuk "harus bayar". Tanpa gradien.
- Status konsisten: *Belum bayar* (coral), *Menunggu konfirmasi* (amber), *Lunas* (hijau), *Ditolak* (abu),
  ditampilkan sebagai badge persegi dengan titik status.
- Font Geist + Geist Mono; nominal memakai angka tabular. Format rupiah `Rp120.000`.
- Radius kecil (6–12px), border tipis alih-alih bayangan, judul sentence case.
- `/` langsung mengarah ke `/mulai` (isi nama, tanpa login) atau `/dashboard` jika sudah punya sesi; tidak ada halaman landing.
- Target sentuh minimal 44px, fokus keyboard terlihat, label pada setiap input, `prefers-reduced-motion` dihormati.
- Token desain ada di `src/app/globals.css` (`@theme`).
