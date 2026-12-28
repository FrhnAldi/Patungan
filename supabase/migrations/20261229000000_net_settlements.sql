-- =====================================================================
-- Bayar bersih (saling potong utang) per kegiatan
--
-- Contoh: di satu kegiatan Budi berutang Rp35.000 ke Andi (resto, dibayar
-- Andi) dan Andi berutang Rp15.000 ke Budi (kafe, dibayar Budi). Dengan bayar
-- bersih, Budi cukup transfer Rp20.000 ke Andi. Setelah Andi mengonfirmasi,
-- semua tagihan terkait (35.000 dan 15.000) menjadi lunas sekaligus.
--
-- Tagihan per transaksi tetap ada dan tetap bisa dilunasi satu per satu;
-- fitur ini hanya tambahan.
-- =====================================================================

create table public.net_settlements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  -- Pihak yang utangnya lebih besar (yang transfer selisihnya).
  from_user_id uuid not null references public.profiles (id),
  -- Pihak yang menerima selisih dan mengonfirmasi.
  to_user_id uuid not null references public.profiles (id),
  gross_amount bigint not null check (gross_amount > 0),   -- total utang from → to
  offset_amount bigint not null check (offset_amount > 0), -- total utang to → from (dipotong)
  net_amount bigint not null check (net_amount >= 0),      -- yang benar-benar ditransfer
  status text not null default 'reported'
    check (status in ('reported', 'confirmed', 'rejected', 'cancelled')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint net_settlements_not_self check (from_user_id <> to_user_id),
  constraint net_settlements_math check (net_amount = gross_amount - offset_amount)
);
create index net_settlements_event_idx on public.net_settlements (event_id, status);
-- Satu pasangan hanya boleh punya satu bayar bersih yang sedang menunggu per kegiatan.
create unique index net_settlements_one_pending_per_pair on public.net_settlements (
  event_id, least(from_user_id, to_user_id), greatest(from_user_id, to_user_id)
) where status = 'reported';

alter table public.settlements
  add column net_id uuid references public.net_settlements (id) on delete set null;
create index settlements_net_idx on public.settlements (net_id) where net_id is not null;

alter table public.net_settlements enable row level security;
create policy "net_settlements: anggota kelompok dapat melihat" on public.net_settlements
  for select to authenticated using (
    exists (select 1 from public.events e where e.id = event_id and public.is_group_member(e.group_id))
  );
-- Penulisan hanya lewat RPC di bawah.
revoke all on public.net_settlements from anon;
revoke insert, update, delete on public.net_settlements from authenticated;
grant select on public.net_settlements to authenticated;

-- Nominal settlement berubah (transaksi diedit) → lepas dari bayar bersih.
-- Bayar bersih yang masih menunggu akan terdeteksi tidak cocok saat dikonfirmasi.
create or replace function public.detach_settlement_from_net()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.net_id := null;
  return new;
end;
$$;

create trigger settlements_detach_net before update of amount on public.settlements
  for each row
  when (old.net_id is not null and old.amount is distinct from new.amount)
  execute function public.detach_settlement_from_net();

create or replace function public.format_rupiah(p_amount bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'Rp' || replace(to_char(p_amount, 'FM999,999,999,999,990'), ',', '.');
$$;

-- Buka kembali semua tagihan dalam bayar bersih (dipakai saat ditolak/dibatalkan).
create or replace function public.release_net_settlement(p_net_id uuid, p_from_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n public.net_settlements%rowtype;
begin
  select * into v_n from public.net_settlements where id = p_net_id;
  update public.settlements s
  set status = case when s.debtor_user_id = v_n.from_user_id then p_from_status else 'unpaid' end,
      reported_at = null,
      net_id = null,
      note = p_note
  where s.net_id = p_net_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: lapor bayar bersih (oleh pihak yang utangnya lebih besar)
-- ---------------------------------------------------------------------
create or replace function public.report_net_settlement(
  p_event_id uuid,
  p_counterpart uuid,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_gross bigint;
  v_offset bigint;
  v_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then
    raise exception 'Sesi tidak ditemukan.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.events e where e.id = p_event_id and public.is_group_member(e.group_id)
  ) then
    raise exception 'Kegiatan tidak ditemukan.' using errcode = '42501';
  end if;
  if p_counterpart is null or p_counterpart = v_uid then
    raise exception 'Pilih anggota lain.' using errcode = '22023';
  end if;

  -- Kunci tagihan terbuka di antara kedua orang dalam kegiatan ini.
  perform 1
  from public.settlements s
  join public.transactions t on t.id = s.transaction_id
  where t.event_id = p_event_id
    and s.net_id is null
    and s.status in ('unpaid', 'rejected')
    and ((s.debtor_user_id = v_uid and s.payer_user_id = p_counterpart)
      or (s.debtor_user_id = p_counterpart and s.payer_user_id = v_uid))
  for update of s;

  select
    coalesce(sum(s.amount) filter (where s.debtor_user_id = v_uid), 0),
    coalesce(sum(s.amount) filter (where s.debtor_user_id = p_counterpart), 0)
  into v_gross, v_offset
  from public.settlements s
  join public.transactions t on t.id = s.transaction_id
  where t.event_id = p_event_id
    and s.net_id is null
    and s.status in ('unpaid', 'rejected')
    and ((s.debtor_user_id = v_uid and s.payer_user_id = p_counterpart)
      or (s.debtor_user_id = p_counterpart and s.payer_user_id = v_uid));

  if v_gross = 0 then
    raise exception 'Tidak ada tagihan terbuka darimu ke orang ini di kegiatan ini.' using errcode = '22023';
  end if;
  if v_offset = 0 then
    raise exception 'Tidak ada utang balik yang bisa dipotong. Bayar per transaksi seperti biasa.' using errcode = '22023';
  end if;
  if v_gross < v_offset then
    raise exception 'Utangmu lebih kecil, jadi selisihnya dibayar oleh pihak lain.' using errcode = '22023';
  end if;

  insert into public.net_settlements (event_id, from_user_id, to_user_id, gross_amount, offset_amount, net_amount, note)
  values (p_event_id, v_uid, p_counterpart, v_gross, v_offset, v_gross - v_offset, v_note)
  returning id into v_id;

  update public.settlements s
  set net_id = v_id,
      status = 'reported',
      reported_at = now(),
      note = case
        when s.debtor_user_id = v_uid then
          format('Bayar bersih %s (dipotong %s)', public.format_rupiah(v_gross - v_offset), public.format_rupiah(v_offset))
        else 'Dipotong dari utang lawan (bayar bersih)'
      end
  from public.transactions t
  where t.id = s.transaction_id
    and t.event_id = p_event_id
    and s.net_id is null
    and s.status in ('unpaid', 'rejected')
    and ((s.debtor_user_id = v_uid and s.payer_user_id = p_counterpart)
      or (s.debtor_user_id = p_counterpart and s.payer_user_id = v_uid));

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: konfirmasi (oleh penerima selisih)
-- Mengembalikan status akhir: 'confirmed', atau 'cancelled' jika transaksi
-- terkait sudah berubah sejak dilaporkan (tagihan dibuka kembali).
-- ---------------------------------------------------------------------
create or replace function public.confirm_net_settlement(p_net_id uuid, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n public.net_settlements%rowtype;
  v_gross bigint;
  v_offset bigint;
begin
  select * into v_n from public.net_settlements where id = p_net_id for update;
  if not found or v_n.to_user_id is distinct from auth.uid() then
    raise exception 'Hanya penerima bayar bersih yang dapat mengonfirmasi.' using errcode = '42501';
  end if;
  if v_n.status <> 'reported' then
    raise exception 'Bayar bersih ini sudah diproses.' using errcode = '22023';
  end if;

  perform 1 from public.settlements where net_id = p_net_id for update;
  select
    coalesce(sum(amount) filter (where debtor_user_id = v_n.from_user_id), 0),
    coalesce(sum(amount) filter (where debtor_user_id = v_n.to_user_id), 0)
  into v_gross, v_offset
  from public.settlements where net_id = p_net_id;

  if v_gross <> v_n.gross_amount or v_offset <> v_n.offset_amount then
    perform public.release_net_settlement(p_net_id, 'unpaid',
      'Bayar bersih dibatalkan karena transaksi berubah. Silakan hitung ulang.');
    update public.net_settlements
    set status = 'cancelled', decided_at = now(), note = 'Transaksi berubah sebelum dikonfirmasi'
    where id = p_net_id;
    return 'cancelled';
  end if;

  update public.settlements s
  set status = 'confirmed',
      confirmed_at = now(),
      note = case
        when s.debtor_user_id = v_n.from_user_id then
          format('Lunas lewat bayar bersih %s', public.format_rupiah(v_n.net_amount))
        else 'Lunas dengan saling potong (bayar bersih)'
      end
  where s.net_id = p_net_id;

  update public.net_settlements
  set status = 'confirmed', decided_at = now(),
      note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), note)
  where id = p_net_id;
  return 'confirmed';
end;
$$;

-- RPC: tolak (oleh penerima) — transfer selisih belum masuk.
create or replace function public.reject_net_settlement(p_net_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n public.net_settlements%rowtype;
  v_note text := coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Transfer bayar bersih belum diterima');
begin
  select * into v_n from public.net_settlements where id = p_net_id for update;
  if not found or v_n.to_user_id is distinct from auth.uid() then
    raise exception 'Hanya penerima bayar bersih yang dapat menolak.' using errcode = '42501';
  end if;
  if v_n.status <> 'reported' then
    raise exception 'Bayar bersih ini sudah diproses.' using errcode = '22023';
  end if;
  perform public.release_net_settlement(p_net_id, 'rejected', 'Bayar bersih ditolak: ' || v_note);
  update public.net_settlements set status = 'rejected', decided_at = now(), note = v_note where id = p_net_id;
end;
$$;

-- RPC: batalkan (oleh pelapor) sebelum dikonfirmasi.
create or replace function public.cancel_net_settlement(p_net_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n public.net_settlements%rowtype;
begin
  select * into v_n from public.net_settlements where id = p_net_id for update;
  if not found or v_n.from_user_id is distinct from auth.uid() then
    raise exception 'Hanya pelapor yang dapat membatalkan bayar bersih.' using errcode = '42501';
  end if;
  if v_n.status <> 'reported' then
    raise exception 'Bayar bersih ini sudah diproses.' using errcode = '22023';
  end if;
  perform public.release_net_settlement(p_net_id, 'unpaid', 'Bayar bersih dibatalkan oleh pelapor');
  update public.net_settlements set status = 'cancelled', decided_at = now() where id = p_net_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC status per transaksi: sama seperti sebelumnya, ditambah penjagaan
-- agar tagihan yang sedang diproses lewat bayar bersih tidak diubah sendiri.
-- ---------------------------------------------------------------------
create or replace function public.report_settlement(p_settlement_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.settlements%rowtype;
begin
  select * into v_s from public.settlements where id = p_settlement_id for update;
  if not found or v_s.debtor_user_id is distinct from auth.uid() then
    raise exception 'Hanya pengirim transfer yang dapat melaporkan pembayaran ini.' using errcode = '42501';
  end if;
  if v_s.status not in ('unpaid', 'rejected') then
    raise exception 'Pembayaran ini sudah dilaporkan atau dikonfirmasi.' using errcode = '22023';
  end if;
  update public.settlements
  set status = 'reported', reported_at = now(), note = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_settlement_id;
end;
$$;

create or replace function public.confirm_settlement(p_settlement_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.settlements%rowtype;
begin
  select * into v_s from public.settlements where id = p_settlement_id for update;
  if not found or v_s.payer_user_id is distinct from auth.uid() then
    raise exception 'Hanya penerima transfer yang dapat mengonfirmasi pembayaran ini.' using errcode = '42501';
  end if;
  if v_s.status = 'confirmed' then
    return;
  end if;
  if v_s.net_id is not null and v_s.status = 'reported' then
    raise exception 'Tagihan ini sedang diproses lewat bayar bersih. Konfirmasi dari halaman kegiatan.' using errcode = '22023';
  end if;
  update public.settlements
  set status = 'confirmed', confirmed_at = now(),
      note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Dikonfirmasi lunas oleh penerima')
  where id = p_settlement_id;
end;
$$;

create or replace function public.reject_settlement(p_settlement_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.settlements%rowtype;
begin
  select * into v_s from public.settlements where id = p_settlement_id for update;
  if not found or v_s.payer_user_id is distinct from auth.uid() then
    raise exception 'Hanya penerima transfer yang dapat menolak laporan pembayaran ini.' using errcode = '42501';
  end if;
  if v_s.status <> 'reported' then
    raise exception 'Hanya laporan yang menunggu konfirmasi yang dapat ditolak.' using errcode = '22023';
  end if;
  if v_s.net_id is not null then
    raise exception 'Tagihan ini sedang diproses lewat bayar bersih. Tolak dari halaman kegiatan.' using errcode = '22023';
  end if;
  update public.settlements
  set status = 'rejected', reported_at = null,
      note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Transfer belum diterima')
  where id = p_settlement_id;
end;
$$;

-- Membatalkan konfirmasi juga melepas tagihan dari bayar bersih lamanya.
create or replace function public.reopen_settlement(p_settlement_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.settlements%rowtype;
begin
  select * into v_s from public.settlements where id = p_settlement_id for update;
  if not found or v_s.payer_user_id is distinct from auth.uid() then
    raise exception 'Hanya penerima transfer yang dapat membatalkan konfirmasi.' using errcode = '42501';
  end if;
  if v_s.net_id is not null and v_s.status = 'reported' then
    raise exception 'Tagihan ini sedang diproses lewat bayar bersih.' using errcode = '22023';
  end if;
  update public.settlements
  set status = 'unpaid', reported_at = null, confirmed_at = null, net_id = null,
      note = 'Konfirmasi dibatalkan oleh penerima'
  where id = p_settlement_id;
end;
$$;

revoke execute on function public.detach_settlement_from_net() from public, anon, authenticated;
revoke execute on function public.release_net_settlement(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.report_net_settlement(uuid, uuid, text) from public, anon;
revoke execute on function public.confirm_net_settlement(uuid, text) from public, anon;
revoke execute on function public.reject_net_settlement(uuid, text) from public, anon;
revoke execute on function public.cancel_net_settlement(uuid) from public, anon;
grant execute on function public.report_net_settlement(uuid, uuid, text) to authenticated;
grant execute on function public.confirm_net_settlement(uuid, text) to authenticated;
grant execute on function public.reject_net_settlement(uuid, text) to authenticated;
grant execute on function public.cancel_net_settlement(uuid) to authenticated;
grant execute on function public.format_rupiah(bigint) to authenticated;
