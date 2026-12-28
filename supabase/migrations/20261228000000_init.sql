-- =====================================================================
-- Split Bill — skema awal
-- Semua nominal uang disimpan sebagai bigint rupiah.
-- Semua tabel memakai Row Level Security (RLS).
-- Penulisan transaksi/item/settlement hanya lewat RPC security definer
-- agar perhitungan disimpan secara atomik dan tervalidasi.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utilitas
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.generate_invite_code()
returns text
language sql
volatile
set search_path = ''
as $$
  -- 10 karakter heksadesimal dari UUID v4 (sumber acak kriptografis).
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
$$;

-- ---------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid not null references public.profiles (id),
  invite_code text not null unique default public.generate_invite_code(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text check (description is null or char_length(description) <= 500),
  event_date timestamptz not null default now(),
  created_by uuid not null references public.profiles (id),
  status text not null default 'active' check (status in ('draft', 'active', 'settled', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_group_idx on public.events (group_id, event_date desc);

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('bank', 'qris')),
  label text not null check (char_length(btrim(label)) between 1 and 60),
  account_name text check (account_name is null or char_length(account_name) <= 100),
  account_number text check (account_number is null or account_number ~ '^[0-9 .-]{3,40}$'),
  bank_name text check (bank_name is null or char_length(bank_name) <= 60),
  qris_image_path text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_methods_bank_requires_number
    check (type <> 'bank' or account_number is not null),
  constraint payment_methods_qris_requires_image
    check (type <> 'qris' or qris_image_path is not null)
);
create index payment_methods_user_idx on public.payment_methods (user_id);
create unique index payment_methods_one_default on public.payment_methods (user_id) where is_default;

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  location text check (location is null or char_length(location) <= 120),
  payer_user_id uuid not null references public.profiles (id),
  payment_method_id uuid references public.payment_methods (id) on delete set null,
  split_mode text not null check (split_mode in ('equal', 'by_item', 'custom')),
  subtotal bigint not null default 0 check (subtotal >= 0),
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  service_amount bigint not null default 0 check (service_amount >= 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  extra_amount bigint not null default 0 check (extra_amount >= 0),
  total_amount bigint not null default 0 check (total_amount >= 0),
  notes text check (notes is null or char_length(notes) <= 500),
  status text not null default 'draft' check (status in ('draft', 'finalized')),
  created_by uuid not null references public.profiles (id),
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_total_consistent check (
    total_amount = subtotal + tax_amount + service_amount + extra_amount - discount_amount
  )
);
create index transactions_event_idx on public.transactions (event_id, created_at);
create index transactions_payer_idx on public.transactions (payer_user_id);

create table public.transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  position integer not null default 0,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  quantity integer not null check (quantity >= 1),
  unit_price bigint not null check (unit_price >= 0),
  line_total bigint not null,
  allocation_mode text not null check (allocation_mode in ('equal', 'custom', 'quantity')),
  notes text,
  constraint transaction_items_line_total check (line_total = quantity * unit_price)
);
create index transaction_items_tx_idx on public.transaction_items (transaction_id, position);

create table public.item_participants (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.transaction_items (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  share_weight numeric check (share_weight is null or share_weight >= 0),
  share_amount bigint check (share_amount is null or share_amount >= 0),
  quantity_share numeric check (quantity_share is null or quantity_share > 0),
  -- Hasil alokasi rupiah final untuk peserta ini (dihitung server).
  allocated_amount bigint not null default 0 check (allocated_amount >= 0),
  unique (item_id, user_id)
);
create index item_participants_user_idx on public.item_participants (user_id);

-- Sumber kebenaran untuk pajak/service/diskon/biaya tambahan.
-- Kolom tax_amount dkk. pada `transactions` adalah ringkasan yang ditulis
-- ulang secara atomik oleh `save_transaction` dari tabel ini.
create table public.transaction_adjustments (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  position integer not null default 0,
  type text not null check (type in ('tax', 'service', 'discount', 'extra')),
  label text not null check (char_length(btrim(label)) between 1 and 60),
  amount bigint not null check (amount >= 0),
  allocation_method text not null check (allocation_method in ('proportional', 'equal', 'custom'))
);
create index transaction_adjustments_tx_idx on public.transaction_adjustments (transaction_id, position);

create table public.adjustment_allocations (
  id uuid primary key default gen_random_uuid(),
  adjustment_id uuid not null references public.transaction_adjustments (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  amount bigint not null check (amount >= 0),
  unique (adjustment_id, user_id)
);

create table public.member_shares (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  item_subtotal bigint not null check (item_subtotal >= 0),
  adjustment_total bigint not null,
  total_owed bigint not null check (total_owed >= 0),
  calculation_version integer not null default 1,
  calculated_at timestamptz not null default now(),
  unique (transaction_id, user_id),
  constraint member_shares_sum check (total_owed = item_subtotal + adjustment_total)
);
create index member_shares_user_idx on public.member_shares (user_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  payer_user_id uuid not null references public.profiles (id),
  debtor_user_id uuid not null references public.profiles (id),
  amount bigint not null check (amount > 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'reported', 'confirmed', 'rejected')),
  reported_at timestamptz,
  confirmed_at timestamptz,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (transaction_id, payer_user_id, debtor_user_id),
  constraint settlements_not_self check (payer_user_id <> debtor_user_id)
);
create index settlements_debtor_idx on public.settlements (debtor_user_id, status);
create index settlements_payer_idx on public.settlements (payer_user_id, status);

-- Audit log. Tidak memakai FK ke transactions agar riwayat tetap ada
-- walaupun transaksi dihapus.
create table public.settlement_events (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid references public.settlements (id) on delete set null,
  transaction_id uuid not null,
  payer_user_id uuid not null,
  debtor_user_id uuid not null,
  actor_user_id uuid,
  old_status text,
  new_status text,
  old_amount bigint,
  new_amount bigint,
  note text,
  created_at timestamptz not null default now()
);
create index settlement_events_settlement_idx on public.settlement_events (settlement_id, created_at);
create index settlement_events_people_idx on public.settlement_events (payer_user_id, debtor_user_id);

-- updated_at triggers
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger groups_updated_at before update on public.groups
  for each row execute function public.set_updated_at();
create trigger events_updated_at before update on public.events
  for each row execute function public.set_updated_at();
create trigger payment_methods_updated_at before update on public.payment_methods
  for each row execute function public.set_updated_at();
create trigger transactions_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();
create trigger settlements_updated_at before update on public.settlements
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Helper untuk RLS (security definer agar tidak rekursif terhadap RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = auth.uid()
  );
$$;

create or replace function public.is_group_owner(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = auth.uid() and gm.role = 'owner'
  );
$$;

create or replace function public.shares_group_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id = auth.uid() or exists (
    select 1
    from public.group_members a
    join public.group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = p_user_id
  );
$$;

create or replace function public.transaction_group_id(p_transaction_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.group_id
  from public.transactions t
  join public.events e on e.id = t.event_id
  where t.id = p_transaction_id;
$$;

create or replace function public.can_access_transaction(p_transaction_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.is_group_member(public.transaction_group_id(p_transaction_id)), false);
$$;

-- ---------------------------------------------------------------------
-- Constraint lintas tabel (trigger)
-- ---------------------------------------------------------------------
create or replace function public.validate_transaction_row()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_group_id uuid;
begin
  select group_id into v_group_id from public.events where id = new.event_id;
  if not exists (
    select 1 from public.group_members where group_id = v_group_id and user_id = new.payer_user_id
  ) then
    raise exception 'Pembayar harus anggota kelompok kegiatan ini.' using errcode = '23514';
  end if;
  if new.payment_method_id is not null and not exists (
    select 1 from public.payment_methods where id = new.payment_method_id and user_id = new.payer_user_id
  ) then
    raise exception 'Metode pembayaran harus milik pembayar.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger transactions_validate before insert or update on public.transactions
  for each row execute function public.validate_transaction_row();

create or replace function public.validate_participant_membership()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tx_id uuid;
begin
  if tg_table_name = 'item_participants' then
    select transaction_id into v_tx_id from public.transaction_items where id = new.item_id;
  elsif tg_table_name = 'adjustment_allocations' then
    select transaction_id into v_tx_id from public.transaction_adjustments where id = new.adjustment_id;
  else
    v_tx_id := new.transaction_id;
  end if;

  if not exists (
    select 1 from public.group_members gm
    where gm.group_id = public.transaction_group_id(v_tx_id) and gm.user_id = new.user_id
  ) then
    raise exception 'Peserta harus anggota kelompok kegiatan ini.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger item_participants_validate before insert or update on public.item_participants
  for each row execute function public.validate_participant_membership();
create trigger adjustment_allocations_validate before insert or update on public.adjustment_allocations
  for each row execute function public.validate_participant_membership();
create trigger member_shares_validate before insert or update on public.member_shares
  for each row execute function public.validate_participant_membership();

-- Audit settlement: setiap perubahan status/nominal dan penghapusan dicatat.
create or replace function public.log_settlement_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.status is distinct from new.status or old.amount is distinct from new.amount then
      insert into public.settlement_events (
        settlement_id, transaction_id, payer_user_id, debtor_user_id, actor_user_id,
        old_status, new_status, old_amount, new_amount, note
      ) values (
        new.id, new.transaction_id, new.payer_user_id, new.debtor_user_id, auth.uid(),
        old.status, new.status, old.amount, new.amount, new.note
      );
    end if;
    return new;
  elsif tg_op = 'INSERT' then
    insert into public.settlement_events (
      settlement_id, transaction_id, payer_user_id, debtor_user_id, actor_user_id,
      old_status, new_status, old_amount, new_amount, note
    ) values (
      new.id, new.transaction_id, new.payer_user_id, new.debtor_user_id, auth.uid(),
      null, new.status, null, new.amount, 'Tagihan dibuat'
    );
    return new;
  else
    insert into public.settlement_events (
      settlement_id, transaction_id, payer_user_id, debtor_user_id, actor_user_id,
      old_status, new_status, old_amount, new_amount, note
    ) values (
      null, old.transaction_id, old.payer_user_id, old.debtor_user_id, auth.uid(),
      old.status, 'deleted', old.amount, null, 'Tagihan dihapus karena transaksi diubah/dihapus'
    );
    return old;
  end if;
end;
$$;

create trigger settlements_audit_insert after insert on public.settlements
  for each row execute function public.log_settlement_change();
create trigger settlements_audit_update after update on public.settlements
  for each row execute function public.log_settlement_change();
create trigger settlements_audit_delete after delete on public.settlements
  for each row execute function public.log_settlement_change();

-- Profil dibuat otomatis saat user mendaftar.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Pengguna'
    ), 60)
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.events enable row level security;
alter table public.payment_methods enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_items enable row level security;
alter table public.item_participants enable row level security;
alter table public.transaction_adjustments enable row level security;
alter table public.adjustment_allocations enable row level security;
alter table public.member_shares enable row level security;
alter table public.settlements enable row level security;
alter table public.settlement_events enable row level security;

-- profiles
create policy "profiles: lihat diri sendiri & teman sekelompok" on public.profiles
  for select to authenticated using (public.shares_group_with(id));
create policy "profiles: ubah milik sendiri" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- groups (pembuatan lewat RPC create_group)
create policy "groups: anggota dapat melihat" on public.groups
  for select to authenticated using (public.is_group_member(id));
create policy "groups: owner dapat mengubah" on public.groups
  for update to authenticated using (public.is_group_owner(id)) with check (public.is_group_owner(id));
create policy "groups: owner dapat menghapus" on public.groups
  for delete to authenticated using (public.is_group_owner(id));

-- group_members (bergabung/keluar lewat RPC)
create policy "group_members: anggota dapat melihat" on public.group_members
  for select to authenticated using (public.is_group_member(group_id));

-- events
create policy "events: anggota dapat melihat" on public.events
  for select to authenticated using (public.is_group_member(group_id));
create policy "events: anggota dapat membuat" on public.events
  for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = auth.uid());
create policy "events: anggota dapat mengubah" on public.events
  for update to authenticated
  using (public.is_group_member(group_id)) with check (public.is_group_member(group_id));
create policy "events: pembuat atau owner dapat menghapus" on public.events
  for delete to authenticated
  using (created_by = auth.uid() or public.is_group_owner(group_id));

-- payment_methods: hanya terlihat oleh pemilik dan teman sekelompok
create policy "payment_methods: lihat milik sendiri & teman sekelompok" on public.payment_methods
  for select to authenticated using (public.shares_group_with(user_id));
create policy "payment_methods: tambah milik sendiri" on public.payment_methods
  for insert to authenticated with check (user_id = auth.uid());
create policy "payment_methods: ubah milik sendiri" on public.payment_methods
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "payment_methods: hapus milik sendiri" on public.payment_methods
  for delete to authenticated using (user_id = auth.uid());

-- transaksi & turunannya: baca oleh anggota kelompok; tulis hanya via RPC
create policy "transactions: anggota dapat melihat" on public.transactions
  for select to authenticated using (public.can_access_transaction(id));
create policy "transaction_items: anggota dapat melihat" on public.transaction_items
  for select to authenticated using (public.can_access_transaction(transaction_id));
create policy "item_participants: anggota dapat melihat" on public.item_participants
  for select to authenticated using (
    exists (
      select 1 from public.transaction_items ti
      where ti.id = item_id and public.can_access_transaction(ti.transaction_id)
    )
  );
create policy "transaction_adjustments: anggota dapat melihat" on public.transaction_adjustments
  for select to authenticated using (public.can_access_transaction(transaction_id));
create policy "adjustment_allocations: anggota dapat melihat" on public.adjustment_allocations
  for select to authenticated using (
    exists (
      select 1 from public.transaction_adjustments ta
      where ta.id = adjustment_id and public.can_access_transaction(ta.transaction_id)
    )
  );
create policy "member_shares: anggota dapat melihat" on public.member_shares
  for select to authenticated using (public.can_access_transaction(transaction_id));
create policy "settlements: anggota dapat melihat" on public.settlements
  for select to authenticated using (public.can_access_transaction(transaction_id));
create policy "settlement_events: pihak terkait dapat melihat" on public.settlement_events
  for select to authenticated using (
    auth.uid() in (payer_user_id, debtor_user_id, actor_user_id)
    or public.can_access_transaction(transaction_id)
  );

-- ---------------------------------------------------------------------
-- RPC: kelompok
-- ---------------------------------------------------------------------
create or replace function public.create_group(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_group_id uuid;
begin
  if v_uid is null then
    raise exception 'Kamu harus login.' using errcode = '28000';
  end if;
  insert into public.groups (name, created_by) values (btrim(p_name), v_uid) returning id into v_group_id;
  insert into public.group_members (group_id, user_id, role) values (v_group_id, v_uid, 'owner');
  return v_group_id;
end;
$$;

create or replace function public.get_invite_preview(p_code text)
returns table (group_id uuid, name text, member_count integer, already_member boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name,
    (select count(*)::integer from public.group_members gm where gm.group_id = g.id),
    exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = auth.uid())
  from public.groups g
  where auth.uid() is not null and g.invite_code = upper(btrim(p_code));
$$;

create or replace function public.join_group(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_group_id uuid;
begin
  if v_uid is null then
    raise exception 'Kamu harus login.' using errcode = '28000';
  end if;
  select id into v_group_id from public.groups where invite_code = upper(btrim(p_code));
  if v_group_id is null then
    raise exception 'Kode undangan tidak valid.' using errcode = 'P0002';
  end if;
  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, v_uid, 'member')
  on conflict (group_id, user_id) do nothing;
  return v_group_id;
end;
$$;

create or replace function public.regenerate_invite_code(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not public.is_group_owner(p_group_id) then
    raise exception 'Hanya owner yang dapat membuat ulang kode undangan.' using errcode = '42501';
  end if;
  update public.groups set invite_code = public.generate_invite_code()
  where id = p_group_id returning invite_code into v_code;
  return v_code;
end;
$$;

create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not public.is_group_member(p_group_id) then
    raise exception 'Kamu bukan anggota kelompok ini.' using errcode = '42501';
  end if;
  if public.is_group_owner(p_group_id) then
    raise exception 'Owner tidak dapat keluar. Hapus kelompok jika sudah tidak dipakai.' using errcode = '42501';
  end if;
  if exists (
    select 1
    from public.settlements s
    join public.transactions t on t.id = s.transaction_id
    join public.events e on e.id = t.event_id
    where e.group_id = p_group_id
      and s.status <> 'confirmed'
      and v_uid in (s.payer_user_id, s.debtor_user_id)
  ) then
    raise exception 'Selesaikan semua tagihan di kelompok ini sebelum keluar.' using errcode = '23514';
  end if;
  delete from public.group_members where group_id = p_group_id and user_id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: transaksi (atomik)
-- ---------------------------------------------------------------------
create or replace function public.save_transaction(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tx_id uuid := nullif(p_payload ->> 'id', '')::uuid;
  v_event_id uuid := nullif(p_payload ->> 'event_id', '')::uuid;
  v_payer uuid := nullif(p_payload ->> 'payer_user_id', '')::uuid;
  v_method uuid := nullif(p_payload ->> 'payment_method_id', '')::uuid;
  v_split_mode text := p_payload ->> 'split_mode';
  v_status text := coalesce(p_payload ->> 'status', 'draft');
  v_version integer := coalesce((p_payload ->> 'calculation_version')::integer, 1);
  v_group_id uuid;
  v_existing public.transactions%rowtype;
  v_item jsonb;
  v_part jsonb;
  v_adj jsonb;
  v_alloc jsonb;
  v_item_id uuid;
  v_adj_id uuid;
  v_qty integer;
  v_price bigint;
  v_line bigint;
  v_amount bigint;
  v_alloc_sum bigint;
  v_pos integer := 0;
  v_subtotal bigint := 0;
  v_tax bigint := 0;
  v_service bigint := 0;
  v_discount bigint := 0;
  v_extra bigint := 0;
  v_total bigint;
  v_shares_sum bigint;
begin
  if v_uid is null then
    raise exception 'Kamu harus login.' using errcode = '28000';
  end if;

  select group_id into v_group_id from public.events where id = v_event_id;
  if v_group_id is null or not public.is_group_member(v_group_id) then
    raise exception 'Kegiatan tidak ditemukan atau kamu bukan anggota kelompoknya.' using errcode = '42501';
  end if;
  if v_status not in ('draft', 'finalized') then
    raise exception 'Status transaksi tidak valid.' using errcode = '22023';
  end if;
  if v_split_mode is null or v_split_mode not in ('equal', 'by_item', 'custom') then
    raise exception 'Mode split tidak valid.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload -> 'items') is distinct from 'array'
     or jsonb_array_length(p_payload -> 'items') = 0 then
    raise exception 'Tambahkan minimal satu item.' using errcode = '22023';
  end if;
  if v_payer is null or not exists (
    select 1 from public.group_members where group_id = v_group_id and user_id = v_payer
  ) then
    raise exception 'Pembayar harus anggota kelompok kegiatan ini.' using errcode = '23514';
  end if;

  if v_tx_id is not null then
    select * into v_existing from public.transactions where id = v_tx_id for update;
    if not found or v_existing.event_id <> v_event_id then
      raise exception 'Transaksi tidak ditemukan.' using errcode = 'P0002';
    end if;
    if not (
      v_existing.created_by = v_uid
      or v_existing.payer_user_id = v_uid
      or public.is_group_owner(v_group_id)
    ) then
      raise exception 'Hanya pembuat, pembayar, atau owner kelompok yang dapat mengubah transaksi ini.'
        using errcode = '42501';
    end if;
    -- Transaksi final tidak kembali ke draft.
    if v_existing.status = 'finalized' then
      v_status := 'finalized';
    end if;

    update public.transactions set
      title = btrim(p_payload ->> 'title'),
      location = nullif(btrim(coalesce(p_payload ->> 'location', '')), ''),
      payer_user_id = v_payer,
      payment_method_id = v_method,
      split_mode = v_split_mode,
      notes = nullif(btrim(coalesce(p_payload ->> 'notes', '')), ''),
      subtotal = 0, tax_amount = 0, service_amount = 0, discount_amount = 0,
      extra_amount = 0, total_amount = 0
    where id = v_tx_id;

    delete from public.transaction_items where transaction_id = v_tx_id;
    delete from public.transaction_adjustments where transaction_id = v_tx_id;
    delete from public.member_shares where transaction_id = v_tx_id;
  else
    insert into public.transactions (
      event_id, title, location, payer_user_id, payment_method_id, split_mode, notes, status, created_by
    ) values (
      v_event_id,
      btrim(p_payload ->> 'title'),
      nullif(btrim(coalesce(p_payload ->> 'location', '')), ''),
      v_payer, v_method, v_split_mode,
      nullif(btrim(coalesce(p_payload ->> 'notes', '')), ''),
      'draft', v_uid
    ) returning id into v_tx_id;
  end if;

  -- Item & peserta
  for v_item in select value from jsonb_array_elements(p_payload -> 'items') loop
    v_pos := v_pos + 1;
    v_qty := (v_item ->> 'quantity')::integer;
    v_price := (v_item ->> 'unit_price')::bigint;
    if v_qty is null or v_qty < 1 then
      raise exception 'Kuantitas item minimal 1.' using errcode = '22023';
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'Harga item tidak boleh negatif.' using errcode = '22023';
    end if;
    v_line := v_qty * v_price;

    insert into public.transaction_items (
      transaction_id, position, name, quantity, unit_price, line_total, allocation_mode, notes
    ) values (
      v_tx_id, v_pos, btrim(v_item ->> 'name'), v_qty, v_price, v_line,
      v_item ->> 'allocation_mode', nullif(btrim(coalesce(v_item ->> 'notes', '')), '')
    ) returning id into v_item_id;

    v_alloc_sum := 0;
    for v_part in select value from jsonb_array_elements(coalesce(v_item -> 'participants', '[]'::jsonb)) loop
      v_amount := (v_part ->> 'allocated_amount')::bigint;
      if v_amount is null or v_amount < 0 then
        raise exception 'Alokasi item tidak valid.' using errcode = '22023';
      end if;
      insert into public.item_participants (
        item_id, user_id, share_weight, share_amount, quantity_share, allocated_amount
      ) values (
        v_item_id,
        (v_part ->> 'user_id')::uuid,
        nullif(v_part ->> 'share_weight', '')::numeric,
        nullif(v_part ->> 'share_amount', '')::bigint,
        nullif(v_part ->> 'quantity_share', '')::numeric,
        v_amount
      );
      v_alloc_sum := v_alloc_sum + v_amount;
    end loop;

    if v_alloc_sum <> v_line then
      raise exception 'Alokasi item "%" (Rp%) tidak sama dengan total item (Rp%).',
        v_item ->> 'name', v_alloc_sum, v_line using errcode = '23514';
    end if;
    v_subtotal := v_subtotal + v_line;
  end loop;

  -- Penyesuaian (pajak, service, diskon, biaya tambahan)
  v_pos := 0;
  for v_adj in select value from jsonb_array_elements(coalesce(p_payload -> 'adjustments', '[]'::jsonb)) loop
    v_pos := v_pos + 1;
    v_amount := (v_adj ->> 'amount')::bigint;
    if v_amount is null or v_amount < 0 then
      raise exception 'Nominal biaya/diskon tidak boleh negatif.' using errcode = '22023';
    end if;

    insert into public.transaction_adjustments (
      transaction_id, position, type, label, amount, allocation_method
    ) values (
      v_tx_id, v_pos, v_adj ->> 'type', btrim(v_adj ->> 'label'), v_amount, v_adj ->> 'allocation_method'
    ) returning id into v_adj_id;

    v_alloc_sum := 0;
    for v_alloc in select value from jsonb_array_elements(coalesce(v_adj -> 'allocations', '[]'::jsonb)) loop
      if coalesce((v_alloc ->> 'amount')::bigint, -1) < 0 then
        raise exception 'Alokasi biaya tidak valid.' using errcode = '22023';
      end if;
      insert into public.adjustment_allocations (adjustment_id, user_id, amount)
      values (v_adj_id, (v_alloc ->> 'user_id')::uuid, (v_alloc ->> 'amount')::bigint);
      v_alloc_sum := v_alloc_sum + (v_alloc ->> 'amount')::bigint;
    end loop;

    if v_alloc_sum <> v_amount then
      raise exception 'Alokasi "%" tidak sama dengan nominalnya.', v_adj ->> 'label' using errcode = '23514';
    end if;

    case v_adj ->> 'type'
      when 'tax' then v_tax := v_tax + v_amount;
      when 'service' then v_service := v_service + v_amount;
      when 'discount' then v_discount := v_discount + v_amount;
      else v_extra := v_extra + v_amount;
    end case;
  end loop;

  v_total := v_subtotal + v_tax + v_service + v_extra - v_discount;
  if v_total < 0 then
    raise exception 'Diskon tidak boleh melebihi total tagihan.' using errcode = '23514';
  end if;

  -- Bagian per anggota diturunkan dari alokasi yang tersimpan (sumber kebenaran).
  if exists (
    select 1 from public.transaction_share_breakdown(v_tx_id) b where b.total_owed < 0
  ) then
    raise exception 'Diskon membuat bagian salah satu anggota menjadi negatif.' using errcode = '23514';
  end if;

  insert into public.member_shares (
    transaction_id, user_id, item_subtotal, adjustment_total, total_owed, calculation_version, calculated_at
  )
  select v_tx_id, b.user_id, b.item_subtotal, b.adjustment_total, b.total_owed, v_version, now()
  from public.transaction_share_breakdown(v_tx_id) b;

  select coalesce(sum(total_owed), 0) into v_shares_sum from public.member_shares where transaction_id = v_tx_id;
  if v_shares_sum <> v_total then
    raise exception 'Total pembagian (Rp%) tidak sama dengan total tagihan (Rp%).', v_shares_sum, v_total
      using errcode = '23514';
  end if;

  update public.transactions set
    subtotal = v_subtotal,
    tax_amount = v_tax,
    service_amount = v_service,
    discount_amount = v_discount,
    extra_amount = v_extra,
    total_amount = v_total,
    status = v_status,
    finalized_at = case when v_status = 'finalized' then coalesce(finalized_at, now()) else null end
  where id = v_tx_id;

  if v_status = 'finalized' then
    -- Hapus settlement yang tidak lagi berlaku (mis. pembayar berganti / peserta dihapus).
    delete from public.settlements s
    where s.transaction_id = v_tx_id
      and not exists (
        select 1 from public.member_shares m
        where m.transaction_id = v_tx_id
          and m.user_id = s.debtor_user_id
          and s.payer_user_id = v_payer
          and m.user_id <> v_payer
          and m.total_owed > 0
      );

    -- Nominal berubah: perbarui dan reset status agar dicek ulang (tercatat di audit log).
    update public.settlements s set
      amount = m.total_owed,
      status = 'unpaid',
      reported_at = null,
      confirmed_at = null,
      note = format('Nominal diperbarui dari Rp%s menjadi Rp%s karena transaksi diubah.', s.amount, m.total_owed)
    from public.member_shares m
    where s.transaction_id = v_tx_id
      and m.transaction_id = v_tx_id
      and m.user_id = s.debtor_user_id
      and s.amount <> m.total_owed;

    insert into public.settlements (transaction_id, payer_user_id, debtor_user_id, amount)
    select v_tx_id, v_payer, m.user_id, m.total_owed
    from public.member_shares m
    where m.transaction_id = v_tx_id and m.user_id <> v_payer and m.total_owed > 0
    on conflict (transaction_id, payer_user_id, debtor_user_id) do nothing;
  end if;

  return v_tx_id;
end;
$$;

create or replace function public.transaction_share_breakdown(p_transaction_id uuid)
returns table (user_id uuid, item_subtotal bigint, adjustment_total bigint, total_owed bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with items as (
    select ip.user_id, sum(ip.allocated_amount)::bigint as s
    from public.item_participants ip
    join public.transaction_items ti on ti.id = ip.item_id
    where ti.transaction_id = p_transaction_id
    group by ip.user_id
  ),
  adjs as (
    select aa.user_id,
      sum(case when ta.type = 'discount' then -aa.amount else aa.amount end)::bigint as s
    from public.adjustment_allocations aa
    join public.transaction_adjustments ta on ta.id = aa.adjustment_id
    where ta.transaction_id = p_transaction_id
    group by aa.user_id
  ),
  people as (
    select items.user_id from items union select adjs.user_id from adjs
  )
  select p.user_id,
    coalesce(i.s, 0),
    coalesce(a.s, 0),
    coalesce(i.s, 0) + coalesce(a.s, 0)
  from people p
  left join items i on i.user_id = p.user_id
  left join adjs a on a.user_id = p.user_id;
$$;

create or replace function public.delete_transaction(p_transaction_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tx public.transactions%rowtype;
  v_group_id uuid;
begin
  select * into v_tx from public.transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan.' using errcode = 'P0002';
  end if;
  v_group_id := public.transaction_group_id(p_transaction_id);
  if not public.is_group_member(v_group_id) or not (
    v_tx.created_by = v_uid or v_tx.payer_user_id = v_uid or public.is_group_owner(v_group_id)
  ) then
    raise exception 'Kamu tidak berhak menghapus transaksi ini.' using errcode = '42501';
  end if;
  -- Settlement ikut terhapus (cascade) dan tercatat di settlement_events.
  delete from public.transactions where id = p_transaction_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: status pembayaran (manual)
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
  update public.settlements
  set status = 'rejected', reported_at = null,
      note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Transfer belum diterima')
  where id = p_settlement_id;
end;
$$;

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
  update public.settlements
  set status = 'unpaid', reported_at = null, confirmed_at = null, note = 'Konfirmasi dibatalkan oleh penerima'
  where id = p_settlement_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Hak eksekusi fungsi
-- ---------------------------------------------------------------------
revoke execute on function public.create_group(text) from public, anon;
revoke execute on function public.get_invite_preview(text) from public, anon;
revoke execute on function public.join_group(text) from public, anon;
revoke execute on function public.regenerate_invite_code(uuid) from public, anon;
revoke execute on function public.leave_group(uuid) from public, anon;
revoke execute on function public.save_transaction(jsonb) from public, anon;
revoke execute on function public.delete_transaction(uuid) from public, anon;
revoke execute on function public.report_settlement(uuid, text) from public, anon;
revoke execute on function public.confirm_settlement(uuid, text) from public, anon;
revoke execute on function public.reject_settlement(uuid, text) from public, anon;
revoke execute on function public.reopen_settlement(uuid) from public, anon;
revoke execute on function public.transaction_share_breakdown(uuid) from public, anon;

grant execute on function public.create_group(text) to authenticated;
grant execute on function public.get_invite_preview(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.save_transaction(jsonb) to authenticated;
grant execute on function public.delete_transaction(uuid) to authenticated;
grant execute on function public.report_settlement(uuid, text) to authenticated;
grant execute on function public.confirm_settlement(uuid, text) to authenticated;
grant execute on function public.reject_settlement(uuid, text) to authenticated;
grant execute on function public.reopen_settlement(uuid) to authenticated;
grant execute on function public.transaction_share_breakdown(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Storage: bucket privat untuk gambar QRIS
-- Path file: <user_id>/<nama-file>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qris', 'qris', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.can_view_qris(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner text := split_part(p_path, '/', 1);
begin
  if v_owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.shares_group_with(v_owner::uuid);
end;
$$;

create policy "qris: pemilik dapat mengunggah" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'qris' and split_part(name, '/', 1) = auth.uid()::text);
create policy "qris: pemilik dapat mengubah" on storage.objects
  for update to authenticated
  using (bucket_id = 'qris' and split_part(name, '/', 1) = auth.uid()::text);
create policy "qris: pemilik dapat menghapus" on storage.objects
  for delete to authenticated
  using (bucket_id = 'qris' and split_part(name, '/', 1) = auth.uid()::text);
create policy "qris: pemilik & teman sekelompok dapat melihat" on storage.objects
  for select to authenticated
  using (bucket_id = 'qris' and public.can_view_qris(name));
