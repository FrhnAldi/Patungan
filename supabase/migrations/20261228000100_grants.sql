-- =====================================================================
-- Hak akses eksplisit untuk role Supabase.
--
-- Project Supabase baru tidak selalu memberi hak tabel di schema public
-- secara otomatis ke role `authenticated`. Tanpa grant ini, setiap query
-- gagal dengan error 42501 "permission denied for table ...".
-- Keamanan baris tetap dijaga oleh RLS (lihat migration init).
-- Aman dijalankan berulang kali.
-- =====================================================================

grant usage on schema public to anon, authenticated;

-- Tabel: hak dasar untuk pengguna login. RLS membatasi baris mana yang boleh
-- dibaca/ditulis; tabel transaksi tidak punya policy tulis sehingga hanya bisa
-- diubah lewat RPC.
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- Fungsi: helper RLS & RPC. RPC memeriksa auth.uid() sendiri.
grant execute on all functions in schema public to authenticated;

-- Tabel/fungsi yang dibuat kemudian ikut mendapat hak yang sama.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
