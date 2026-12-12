-- =============================================================================
--  ADMIN DALEM - Rabbit Fresh Costing & Profitability (PT Jabon Group Nusantara)
--  Skema database Supabase/Postgres: tabel, keamanan (RLS), fungsi transaksi.
--
--  CARA PAKAI: Supabase Dashboard > SQL Editor > New query > tempel seluruh
--  isi file ini > Run. Aman dijalankan pada project yang masih kosong.
--
--  PRINSIP KEAMANAN
--  - Semua tabel memakai Row Level Security (RLS). Tanpa login + terdaftar
--    sebagai staf aktif, TIDAK ADA data yang bisa dibaca maupun diubah,
--    walaupun seseorang memegang publishable key.
--  - Peran: admin (semua akses), operator (input transaksi), viewer (lihat).
--  - Transaksi stok (pembelian, produksi, penjualan, penyesuaian) hanya lewat
--    fungsi server (RPC) yang memvalidasi stok, menghitung HPP, membuat nomor
--    dokumen, dan mencatat mutasi dalam satu transaksi atomik.
--  - Semua perubahan tercatat di audit_log (siapa, kapan, sebelum/sesudah).
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- -----------------------------------------------------------------------------
-- 1. STAF & PERAN
-- -----------------------------------------------------------------------------
create table public.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null default '',
  email      text,
  role       text not null check (role in ('admin','operator','viewer')),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select s.role from public.staff s where s.user_id = auth.uid() and s.is_active
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = auth.uid() and s.is_active)
$$;

create or replace function public.can_write() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = auth.uid()
                 and s.is_active and s.role in ('admin','operator'))
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = auth.uid()
                 and s.is_active and s.role = 'admin')
$$;

-- -----------------------------------------------------------------------------
-- 2. MASTER DATA
-- -----------------------------------------------------------------------------
create table public.categories (
  id         bigint generated always as identity primary key,
  name       text not null unique check (length(trim(name)) between 1 and 60),
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

create table public.products (
  id              uuid primary key default gen_random_uuid(),
  sku             text not null unique check (sku = upper(sku) and sku ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  name            text not null check (length(trim(name)) between 1 and 160),
  category_id     bigint references public.categories(id) on delete set null,
  uom             text not null default 'kg' check (uom in ('kg','pack','ekor','pcs')),
  selling_price   numeric(14,2) not null default 0 check (selling_price >= 0),
  is_preorder     boolean not null default false,
  track_inventory boolean not null default true,
  status          text not null default 'ACTIVE' check (status in ('ACTIVE','ARCHIVED')),
  description     text not null default '',
  processing_req  text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid default auth.uid()
);

-- Harga referensi pembelian trading (karkas, fillet, organ, dll.)
create table public.trading_prices (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code = upper(code) and length(code) between 2 and 40),
  product_name text not null check (length(trim(product_name)) between 1 and 160),
  product_id   uuid references public.products(id) on delete set null,
  role         text not null default 'CARCASS'
               check (role in ('CARCASS','MEAT','ORGAN','FAT','BONE','BYPRODUCT','PROCESSED','OTHER')),
  price_per_kg numeric(14,2) not null default 0 check (price_per_kg >= 0),
  is_active    boolean not null default true,
  updated_at   timestamptz not null default now()
);

-- Harga beli kelinci hidup per kategori & rentang bobot (tidak boleh tumpang tindih)
create table public.rabbit_tiers (
  id           uuid primary key default gen_random_uuid(),
  category     text not null check (category in ('PEDAGING','LOKAL','HYBRID')),
  min_kg       numeric(6,3) not null check (min_kg >= 0),
  max_kg       numeric(6,3) not null,
  label        text not null default '',
  price_per_kg numeric(14,2) not null check (price_per_kg >= 0),
  updated_at   timestamptz not null default now(),
  check (max_kg >= min_kg),
  constraint rabbit_tiers_no_overlap exclude using gist
    (category with =, numrange(min_kg, max_kg, '[]') with &&)
);

-- Biaya langsung proses (kemasan, giling, label, transport, RPH, dll.)
create table public.direct_costs (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 120),
  amount     numeric(14,2) not null default 0 check (amount >= 0),
  basis      text not null default 'PER_KG_OUTPUT'
             check (basis in ('PER_KG_OUTPUT','PER_KG_INPUT','PER_BATCH','PER_HEAD')),
  note       text not null default '',
  is_active  boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Overhead tetap bulanan (sewa, gaji tetap, listrik minimum, dll.)
create table public.overhead_costs (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 120),
  amount     numeric(14,2) not null default 0 check (amount >= 0),
  is_active  boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Parameter yield: hidup->karkas, deboning karkas, distribusi tulang
create table public.yield_params (
  id               uuid primary key default gen_random_uuid(),
  stage            text not null check (stage in ('LIVE_TO_CARCASS','CARCASS_DEBONING','BONE_DISTRIBUTION')),
  name             text not null check (length(trim(name)) between 1 and 80),
  pct              numeric(6,3) not null default 0 check (pct >= 0 and pct <= 100),
  est_market_price numeric(14,2) not null default 0 check (est_market_price >= 0),
  is_sellable      boolean not null default true,
  output_role      text not null default 'BYPRODUCT'
                   check (output_role in ('CARCASS','MEAT','ORGAN','FAT','BONE','BYPRODUCT','PROCESSED','OTHER')),
  product_id       uuid references public.products(id) on delete set null,
  is_actual        boolean not null default false,
  sort             int not null default 0,
  updated_at       timestamptz not null default now()
);

create table public.app_settings (
  key        text primary key check (key ~ '^[a-z_]{2,40}$'),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 3. OPERASIONAL: BATCH, MUTASI, PRODUKSI, PENJUALAN, SNAPSHOT
-- -----------------------------------------------------------------------------
create table public.doc_counters (
  prefix text not null,
  period text not null,
  last   int  not null default 0,
  primary key (prefix, period)
);

create table public.batches (
  id              uuid primary key default gen_random_uuid(),
  batch_code      text not null unique,
  product_id      uuid references public.products(id) on delete set null,
  material_name   text not null,
  role            text not null check (role in ('LIVE_RABBIT','CARCASS','MEAT','ORGAN','FAT','BONE','BYPRODUCT','PROCESSED','OTHER')),
  origin          text not null check (origin in ('TRADING','OWN_PRODUCTION','REPROCESSING','MIXED')),
  supplier        text not null default '',
  qty_initial_kg  numeric(14,4) not null check (qty_initial_kg > 0),
  qty_kg          numeric(14,4) not null check (qty_kg >= 0),
  head_count      int check (head_count is null or head_count >= 0),
  avg_weight_kg   numeric(8,3),
  rabbit_category text check (rabbit_category is null or rabbit_category in ('PEDAGING','LOKAL','HYBRID')),
  unit_cost       numeric(14,2) not null check (unit_cost >= 0),
  is_estimate     boolean not null default false,
  batch_date      date not null default current_date,
  expiry_date     date,
  source_run_id   uuid,
  notes           text not null default '',
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid()
);
create index batches_product_idx on public.batches(product_id);
create index batches_date_idx on public.batches(batch_date desc);

create table public.stock_movements (
  id         uuid primary key default gen_random_uuid(),
  batch_id   uuid not null references public.batches(id) on delete restrict,
  move_date  date not null default current_date,
  type       text not null check (type in ('PURCHASE_IN','PROD_IN','PROD_OUT','SALE_OUT','SALE_VOID_IN','ADJUST','WASTE')),
  delta_kg   numeric(14,4) not null check (delta_kg <> 0),
  unit_cost  numeric(14,2) not null default 0,
  ref_type   text,
  ref_id     uuid,
  note       text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index stock_movements_batch_idx on public.stock_movements(batch_id);
create index stock_movements_date_idx on public.stock_movements(move_date desc);

create table public.production_runs (
  id          uuid primary key default gen_random_uuid(),
  run_code    text not null unique,
  run_type    text not null check (run_type in ('SLAUGHTER','DEBONING','REPROCESS')),
  run_date    date not null default current_date,
  alloc_mode  text check (alloc_mode is null or alloc_mode in ('NRV','PHYSICAL')),
  inputs      jsonb not null default '[]',
  outputs     jsonb not null default '[]',
  extra_costs jsonb not null default '[]',
  total_cost  numeric(16,2) not null default 0,
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
alter table public.batches
  add constraint batches_source_run_fk foreign key (source_run_id) references public.production_runs(id) on delete set null;

create table public.sales (
  id            uuid primary key default gen_random_uuid(),
  invoice_no    text not null unique,
  sale_date     date not null default current_date,
  customer      text not null check (length(trim(customer)) between 1 and 160),
  product_id    uuid references public.products(id) on delete set null,
  sku_code      text not null default '',
  sku_name      text not null default '',
  batch_id      uuid not null references public.batches(id) on delete restrict,
  batch_code    text not null,
  origin        text not null,
  qty_kg        numeric(14,4) not null check (qty_kg > 0),
  price_per_kg  numeric(14,2) not null check (price_per_kg >= 0),
  discount      numeric(14,2) not null default 0 check (discount >= 0),
  unit_cogs     numeric(14,2) not null check (unit_cogs >= 0),
  revenue       numeric(16,2) generated always as (round(qty_kg * price_per_kg - discount, 2)) stored,
  cogs          numeric(16,2) generated always as (round(qty_kg * unit_cogs, 2)) stored,
  status        text not null default 'POSTED' check (status in ('POSTED','VOID')),
  void_reason   text,
  note          text not null default '',
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid()
);
create index sales_date_idx on public.sales(sale_date desc);

create table public.hpp_snapshots (
  id            uuid primary key default gen_random_uuid(),
  sku_code      text not null default '',
  sku_name      text not null default '',
  scenario      text not null default '',
  qty_kg        numeric(14,4) not null default 0,
  total_hpp     numeric(16,2) not null default 0,
  hpp_per_kg    numeric(14,2) not null default 0,
  selling_price numeric(14,2) not null default 0,
  breakdown     jsonb not null default '[]',
  is_whatif     boolean not null default false,
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid()
);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid default auth.uid(),
  action     text not null,
  table_name text not null,
  row_id     text,
  old_data   jsonb,
  new_data   jsonb
);
create index audit_log_at_idx on public.audit_log(at desc);

-- Ringkasan stok per produk (Moving Weighted Average dari batch yang tersisa)
create or replace view public.v_stock_by_product with (security_invoker = true) as
select p.id as product_id, p.sku, p.name,
       coalesce(sum(b.qty_kg), 0)                         as qty_kg,
       coalesce(sum(b.qty_kg * b.unit_cost), 0)           as stock_value,
       case when coalesce(sum(b.qty_kg),0) > 0
            then round(sum(b.qty_kg * b.unit_cost) / sum(b.qty_kg), 2) else 0 end as avg_cost_per_kg,
       count(b.id) filter (where b.qty_kg > 0)            as active_batches
from public.products p
left join public.batches b on b.product_id = p.id and b.qty_kg > 0
group by p.id, p.sku, p.name;

-- -----------------------------------------------------------------------------
-- 4. TRIGGER: updated_at & AUDIT LOG
-- -----------------------------------------------------------------------------
create or replace function public.tg_set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create or replace function public.tg_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log(action, table_name, row_id, old_data, new_data)
  values (tg_op, tg_table_name,
          coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
                   (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'user_id',
                   (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'key'),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['staff','products','trading_prices','rabbit_tiers','direct_costs',
                           'overhead_costs','yield_params','app_settings'] loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function public.tg_set_updated_at()', t);
  end loop;
  foreach t in array array['staff','categories','products','trading_prices','rabbit_tiers','direct_costs',
                           'overhead_costs','yield_params','app_settings','batches','sales',
                           'production_runs','hpp_snapshots'] loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function public.tg_audit()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['staff','categories','products','trading_prices','rabbit_tiers','direct_costs',
                           'overhead_costs','yield_params','app_settings','doc_counters','batches',
                           'stock_movements','production_runs','sales','hpp_snapshots','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- staf: lihat diri sendiri; admin lihat & kelola semua (lewat fungsi admin_* di bawah)
create policy staff_select on public.staff for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- master data: semua staf aktif boleh baca; hanya admin yang boleh ubah
do $$
declare t text;
begin
  foreach t in array array['categories','products','trading_prices','rabbit_tiers','direct_costs',
                           'overhead_costs','yield_params','app_settings'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staff())', t||'_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_admin())', t||'_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t||'_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_admin())', t||'_delete', t);
  end loop;
end $$;

-- operasional: hanya BACA langsung; tulis hanya via fungsi RPC di bawah
create policy batches_select          on public.batches          for select to authenticated using (public.is_staff());
create policy stock_movements_select  on public.stock_movements  for select to authenticated using (public.is_staff());
create policy production_runs_select  on public.production_runs  for select to authenticated using (public.is_staff());
create policy sales_select            on public.sales            for select to authenticated using (public.is_staff());

-- snapshot HPP: staf baca, operator/admin simpan, admin hapus
create policy hpp_snapshots_select on public.hpp_snapshots for select to authenticated using (public.is_staff());
create policy hpp_snapshots_insert on public.hpp_snapshots for insert to authenticated
  with check (public.can_write() and created_by = auth.uid());
create policy hpp_snapshots_delete on public.hpp_snapshots for delete to authenticated using (public.is_admin());

-- audit log: hanya admin yang bisa membaca; tidak ada yang bisa mengubah
create policy audit_log_select on public.audit_log for select to authenticated using (public.is_admin());

-- tutup akses anonim sepenuhnya
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
revoke insert, update, delete on public.batches, public.stock_movements, public.production_runs,
       public.sales, public.doc_counters, public.audit_log from authenticated;
revoke update on public.hpp_snapshots from authenticated;
revoke insert, update, delete on public.staff from authenticated;

-- -----------------------------------------------------------------------------
-- 6. FUNGSI TRANSAKSI (RPC)
-- -----------------------------------------------------------------------------
-- Nomor dokumen berurutan per bulan: PREFIX-YYYYMM-0001
create or replace function public.next_doc_code(p_prefix text, p_date date default current_date)
returns text language plpgsql security definer set search_path = '' as $$
declare v_period text := to_char(p_date, 'YYYYMM'); v_n int;
begin
  insert into public.doc_counters(prefix, period, last) values (p_prefix, v_period, 1)
  on conflict (prefix, period) do update set last = public.doc_counters.last + 1
  returning last into v_n;
  return p_prefix || '-' || v_period || '-' || lpad(v_n::text, 4, '0');
end $$;

create or replace function public.assert_writer() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_write() then
    raise exception 'Akses ditolak: hanya admin/operator yang boleh mencatat transaksi.' using errcode = '42501';
  end if;
end $$;

-- 6a. PEMBELIAN -> batch baru + mutasi PURCHASE_IN
create or replace function public.record_purchase(
  p_source            text,      -- TRADING | LIVE_RABBIT
  p_supplier          text,
  p_qty_kg            numeric,
  p_extra_cost        numeric default 0,
  p_trading_price_id  uuid default null,
  p_unit_price        numeric default null,   -- harga faktur aktual; null = pakai harga master
  p_rabbit_category   text default null,
  p_avg_weight_kg     numeric default null,
  p_head_count        int default null,
  p_batch_date        date default current_date,
  p_expiry_date       date default null,
  p_note              text default ''
) returns public.batches
language plpgsql security definer set search_path = '' as $$
declare
  v_tp public.trading_prices; v_tier public.rabbit_tiers; v_b public.batches;
  v_price numeric; v_unit numeric; v_code text; v_name text; v_role text; v_product uuid; v_origin text;
begin
  perform public.assert_writer();
  if p_qty_kg is null or p_qty_kg <= 0 then raise exception 'Jumlah (kg) harus lebih dari 0.'; end if;
  if coalesce(p_extra_cost,0) < 0 then raise exception 'Biaya tambahan tidak boleh negatif.'; end if;
  if length(trim(coalesce(p_supplier,''))) = 0 then raise exception 'Nama pemasok wajib diisi.'; end if;

  if p_source = 'TRADING' then
    select * into v_tp from public.trading_prices where id = p_trading_price_id;
    if not found then raise exception 'Produk trading tidak ditemukan. Isi Master Harga Trading terlebih dulu.'; end if;
    v_price   := coalesce(p_unit_price, v_tp.price_per_kg);
    v_name    := v_tp.product_name;
    v_role    := v_tp.role;
    v_product := v_tp.product_id;
    v_origin  := 'TRADING';
    v_code    := public.next_doc_code('BCH-TRD', p_batch_date);
  elsif p_source = 'LIVE_RABBIT' then
    if p_avg_weight_kg is null or p_avg_weight_kg <= 0 then raise exception 'Bobot rata-rata kelinci wajib diisi (> 0 kg).'; end if;
    select * into v_tier from public.rabbit_tiers
     where category = p_rabbit_category and p_avg_weight_kg between min_kg and max_kg;
    if not found then
      raise exception 'Bobot % kg untuk kategori % tidak masuk tier harga mana pun. Tambahkan/perbaiki tier di Master Data.',
        p_avg_weight_kg, p_rabbit_category;
    end if;
    v_price   := coalesce(p_unit_price, v_tier.price_per_kg);
    v_name    := 'Kelinci hidup ' || p_rabbit_category || ' (' || p_avg_weight_kg || ' kg/ekor)';
    v_role    := 'LIVE_RABBIT';
    v_product := null;
    v_origin  := 'OWN_PRODUCTION';
    v_code    := public.next_doc_code('BCH-LVR', p_batch_date);
  else
    raise exception 'Sumber pembelian tidak dikenal.';
  end if;

  if v_price < 0 then raise exception 'Harga tidak boleh negatif.'; end if;
  v_unit := round(v_price + coalesce(p_extra_cost,0) / p_qty_kg, 2);

  insert into public.batches(batch_code, product_id, material_name, role, origin, supplier,
                             qty_initial_kg, qty_kg, head_count, avg_weight_kg, rabbit_category,
                             unit_cost, is_estimate, batch_date, expiry_date, notes)
  values (v_code, v_product, v_name, v_role, v_origin, trim(p_supplier),
          p_qty_kg, p_qty_kg, p_head_count, p_avg_weight_kg,
          case when p_source = 'LIVE_RABBIT' then p_rabbit_category end,
          v_unit, false, p_batch_date, p_expiry_date, coalesce(p_note,''))
  returning * into v_b;

  insert into public.stock_movements(batch_id, move_date, type, delta_kg, unit_cost, ref_type, note)
  values (v_b.id, p_batch_date, 'PURCHASE_IN', p_qty_kg, v_unit, 'PURCHASE',
          'Pembelian dari ' || trim(p_supplier) || case when coalesce(p_note,'') <> '' then ' - ' || p_note else '' end);
  return v_b;
end $$;

-- 6b. PENJUALAN -> kurangi stok batch, catat HPP (COGS) dari unit cost batch
create or replace function public.record_sale(
  p_batch_id     uuid,
  p_customer     text,
  p_qty_kg       numeric,
  p_price_per_kg numeric,
  p_discount     numeric default 0,
  p_sale_date    date default current_date,
  p_note         text default ''
) returns public.sales
language plpgsql security definer set search_path = '' as $$
declare v_b public.batches; v_p public.products; v_s public.sales; v_inv text;
begin
  perform public.assert_writer();
  if p_qty_kg is null or p_qty_kg <= 0 then raise exception 'Kuantitas penjualan harus lebih dari 0 kg.'; end if;
  if p_price_per_kg is null or p_price_per_kg < 0 then raise exception 'Harga jual tidak valid.'; end if;
  if coalesce(p_discount,0) < 0 then raise exception 'Diskon tidak boleh negatif.'; end if;
  if length(trim(coalesce(p_customer,''))) = 0 then raise exception 'Nama pelanggan wajib diisi.'; end if;

  select * into v_b from public.batches where id = p_batch_id for update;
  if not found then raise exception 'Batch tidak ditemukan.'; end if;
  if v_b.role = 'LIVE_RABBIT' then raise exception 'Batch kelinci hidup tidak dijual langsung dari modul ini.'; end if;
  if v_b.qty_kg < p_qty_kg then
    raise exception 'Stok batch % hanya % kg, tidak cukup untuk % kg.', v_b.batch_code, round(v_b.qty_kg,3), p_qty_kg;
  end if;
  if coalesce(p_discount,0) > p_qty_kg * p_price_per_kg then raise exception 'Diskon melebihi nilai penjualan.'; end if;

  select * into v_p from public.products where id = v_b.product_id;
  v_inv := public.next_doc_code('INV', p_sale_date);

  update public.batches set qty_kg = qty_kg - p_qty_kg where id = v_b.id;

  insert into public.sales(invoice_no, sale_date, customer, product_id, sku_code, sku_name, batch_id, batch_code,
                           origin, qty_kg, price_per_kg, discount, unit_cogs, note)
  values (v_inv, p_sale_date, trim(p_customer), v_b.product_id, coalesce(v_p.sku,''),
          coalesce(v_p.name, v_b.material_name), v_b.id, v_b.batch_code, v_b.origin,
          p_qty_kg, p_price_per_kg, coalesce(p_discount,0), v_b.unit_cost, coalesce(p_note,''))
  returning * into v_s;

  insert into public.stock_movements(batch_id, move_date, type, delta_kg, unit_cost, ref_type, ref_id, note)
  values (v_b.id, p_sale_date, 'SALE_OUT', -p_qty_kg, v_b.unit_cost, 'SALE', v_s.id, v_inv || ' - ' || trim(p_customer));
  return v_s;
end $$;

-- 6c. BATALKAN PENJUALAN (admin) -> stok kembali
create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns public.sales language plpgsql security definer set search_path = '' as $$
declare v_s public.sales;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh membatalkan penjualan.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Alasan pembatalan wajib diisi.'; end if;
  select * into v_s from public.sales where id = p_sale_id for update;
  if not found then raise exception 'Penjualan tidak ditemukan.'; end if;
  if v_s.status = 'VOID' then raise exception 'Penjualan ini sudah dibatalkan.'; end if;
  update public.batches set qty_kg = qty_kg + v_s.qty_kg where id = v_s.batch_id;
  update public.sales set status = 'VOID', void_reason = trim(p_reason) where id = v_s.id returning * into v_s;
  insert into public.stock_movements(batch_id, type, delta_kg, unit_cost, ref_type, ref_id, note)
  values (v_s.batch_id, 'SALE_VOID_IN', v_s.qty_kg, v_s.unit_cogs, 'SALE_VOID', v_s.id,
          'Batal ' || v_s.invoice_no || ': ' || trim(p_reason));
  return v_s;
end $$;

-- 6d. PENYESUAIAN / SUSUT STOK
create or replace function public.adjust_stock(p_batch_id uuid, p_delta_kg numeric, p_type text, p_note text)
returns public.batches language plpgsql security definer set search_path = '' as $$
declare v_b public.batches;
begin
  perform public.assert_writer();
  if p_type not in ('ADJUST','WASTE') then raise exception 'Jenis penyesuaian tidak valid.'; end if;
  if p_delta_kg is null or p_delta_kg = 0 then raise exception 'Selisih (kg) tidak boleh 0.'; end if;
  if p_type = 'WASTE' and p_delta_kg > 0 then raise exception 'Susut/rusak harus bernilai negatif.'; end if;
  if length(trim(coalesce(p_note,''))) < 3 then raise exception 'Keterangan penyesuaian wajib diisi.'; end if;
  select * into v_b from public.batches where id = p_batch_id for update;
  if not found then raise exception 'Batch tidak ditemukan.'; end if;
  if v_b.qty_kg + p_delta_kg < 0 then raise exception 'Stok tidak boleh menjadi negatif (sisa % kg).', round(v_b.qty_kg,3); end if;
  update public.batches set qty_kg = qty_kg + p_delta_kg where id = v_b.id returning * into v_b;
  insert into public.stock_movements(batch_id, type, delta_kg, unit_cost, ref_type, note)
  values (v_b.id, p_type, p_delta_kg, v_b.unit_cost, 'ADJUSTMENT', trim(p_note));
  return v_b;
end $$;

-- 6e. PROSES BERSAMA (POTONG / DEBONING) dengan alokasi joint cost
--     p_outputs: [{"name":"Karkas","qty_kg":62,"market_price":90000,"sellable":true,
--                  "role":"CARCASS","product_id":null}]
create or replace function public.post_joint_process(
  p_run_type       text,      -- SLAUGHTER | DEBONING
  p_input_batch_id uuid,
  p_input_kg       numeric,
  p_extra_cost     numeric,
  p_alloc_mode     text,      -- NRV | PHYSICAL
  p_outputs        jsonb,
  p_is_actual      boolean default false,
  p_run_date       date default current_date,
  p_note           text default ''
) returns public.production_runs
language plpgsql security definer set search_path = '' as $$
declare
  v_in public.batches; v_run public.production_runs; v_o jsonb; v_b public.batches;
  v_joint numeric; v_basis_total numeric := 0; v_basis numeric; v_alloc numeric; v_qty numeric;
  v_out_kg numeric := 0; v_run_code text; v_outputs jsonb := '[]'; v_prefix text; v_allocated numeric := 0;
  v_n int := 0; v_i int := 0;
begin
  perform public.assert_writer();
  if p_run_type not in ('SLAUGHTER','DEBONING') then raise exception 'Jenis proses tidak valid.'; end if;
  if p_alloc_mode not in ('NRV','PHYSICAL') then raise exception 'Metode alokasi tidak valid.'; end if;
  if p_input_kg is null or p_input_kg <= 0 then raise exception 'Bobot input harus lebih dari 0 kg.'; end if;
  if coalesce(p_extra_cost,0) < 0 then raise exception 'Biaya tambahan tidak boleh negatif.'; end if;
  if jsonb_typeof(p_outputs) <> 'array' or jsonb_array_length(p_outputs) = 0 then raise exception 'Daftar output kosong.'; end if;

  select * into v_in from public.batches where id = p_input_batch_id for update;
  if not found then raise exception 'Batch input tidak ditemukan.'; end if;
  if p_run_type = 'SLAUGHTER' and v_in.role <> 'LIVE_RABBIT' then raise exception 'Proses potong harus memakai batch kelinci hidup.'; end if;
  if p_run_type = 'DEBONING' and v_in.role <> 'CARCASS' then raise exception 'Deboning harus memakai batch karkas.'; end if;
  if v_in.qty_kg < p_input_kg then raise exception 'Stok batch % hanya % kg.', v_in.batch_code, round(v_in.qty_kg,3); end if;

  v_joint := round(p_input_kg * v_in.unit_cost + coalesce(p_extra_cost,0), 2);

  -- dasar alokasi: hanya output yang bisa dijual (agar seluruh biaya terserap)
  for v_o in select * from jsonb_array_elements(p_outputs) loop
    v_qty := coalesce((v_o->>'qty_kg')::numeric, 0);
    if v_qty < 0 then raise exception 'Bobot output tidak boleh negatif.'; end if;
    v_out_kg := v_out_kg + v_qty;
    if coalesce((v_o->>'sellable')::boolean, true) and v_qty > 0 then
      v_n := v_n + 1;
      v_basis_total := v_basis_total + case when p_alloc_mode = 'NRV'
        then v_qty * coalesce((v_o->>'market_price')::numeric, 0) else v_qty end;
    end if;
  end loop;
  if v_out_kg > p_input_kg * 1.0001 then raise exception 'Total output (% kg) melebihi input (% kg).', round(v_out_kg,3), p_input_kg; end if;
  if v_basis_total <= 0 then
    raise exception 'Tidak ada dasar alokasi. Untuk metode NRV isi harga pasar estimasi output yang bisa dijual.';
  end if;

  v_prefix   := case when p_run_type = 'SLAUGHTER' then 'BCH-SLT' else 'BCH-DBN' end;
  v_run_code := public.next_doc_code(case when p_run_type = 'SLAUGHTER' then 'RUN-SLT' else 'RUN-DBN' end, p_run_date);

  insert into public.production_runs(run_code, run_type, run_date, alloc_mode, inputs, total_cost, extra_costs, notes)
  values (v_run_code, p_run_type, p_run_date, p_alloc_mode,
          jsonb_build_array(jsonb_build_object('batch_id', v_in.id, 'batch_code', v_in.batch_code,
                            'qty_kg', p_input_kg, 'unit_cost', v_in.unit_cost)),
          v_joint, jsonb_build_array(jsonb_build_object('name','Biaya tambahan','amount',coalesce(p_extra_cost,0))),
          coalesce(p_note,''))
  returning * into v_run;

  update public.batches set qty_kg = qty_kg - p_input_kg where id = v_in.id;
  insert into public.stock_movements(batch_id, move_date, type, delta_kg, unit_cost, ref_type, ref_id, note)
  values (v_in.id, p_run_date, 'PROD_OUT', -p_input_kg, v_in.unit_cost, 'PRODUCTION', v_run.id, v_run_code || ' - input proses');

  for v_o in select * from jsonb_array_elements(p_outputs) loop
    v_qty := coalesce((v_o->>'qty_kg')::numeric, 0);
    if coalesce((v_o->>'sellable')::boolean, true) and v_qty > 0 then
      v_i := v_i + 1;
      v_basis := case when p_alloc_mode = 'NRV' then v_qty * coalesce((v_o->>'market_price')::numeric,0) else v_qty end;
      if v_i = v_n then v_alloc := v_joint - v_allocated;            -- sisa pembulatan ke output terakhir
      else v_alloc := round(v_joint * v_basis / v_basis_total, 2); end if;
      v_allocated := v_allocated + v_alloc;
      begin
        insert into public.batches(batch_code, product_id, material_name, role, origin, supplier, qty_initial_kg, qty_kg,
                                   unit_cost, is_estimate, batch_date, source_run_id, notes)
        values (public.next_doc_code(v_prefix, p_run_date),
                nullif(v_o->>'product_id','')::uuid,
                coalesce(nullif(trim(v_o->>'name'),''), 'Output'),
                coalesce(nullif(v_o->>'role',''), 'BYPRODUCT'),
                'OWN_PRODUCTION', 'Produksi internal ' || v_run_code, v_qty, v_qty,
                round(v_alloc / v_qty, 2), not coalesce(p_is_actual,false), p_run_date, v_run.id, coalesce(p_note,''))
        returning * into v_b;
        insert into public.stock_movements(batch_id, move_date, type, delta_kg, unit_cost, ref_type, ref_id, note)
        values (v_b.id, p_run_date, 'PROD_IN', v_qty, v_b.unit_cost, 'PRODUCTION', v_run.id, v_run_code || ' - output');
        v_outputs := v_outputs || jsonb_build_object('batch_id', v_b.id, 'batch_code', v_b.batch_code, 'name', v_b.material_name,
                                                     'qty_kg', v_qty, 'allocated_cost', v_alloc, 'unit_cost', v_b.unit_cost);
      end;
    else
      v_outputs := v_outputs || jsonb_build_object('name', v_o->>'name', 'qty_kg', v_qty, 'allocated_cost', 0,
                                                   'note', 'tidak dijual / susut proses');
    end if;
  end loop;

  update public.production_runs set outputs = v_outputs where id = v_run.id returning * into v_run;
  return v_run;
end $$;

-- 6f. REPROSES / MIX (mis. Raw Mix 85/10/5) -> konsumsi batch input, buat batch output
--     p_lines: [{"batch_id":"...","qty_kg":97.75}]   p_extra_costs: [{"name":"Kemasan","amount":86250}]
create or replace function public.post_reprocess(
  p_output_product_id uuid,
  p_output_kg         numeric,
  p_lines             jsonb,
  p_extra_costs       jsonb default '[]',
  p_run_date          date default current_date,
  p_note              text default ''
) returns public.production_runs
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.products; v_l jsonb; v_b public.batches; v_out public.batches; v_run public.production_runs;
  v_qty numeric; v_total numeric := 0; v_extra numeric := 0; v_inputs jsonb := '[]'; v_origins text[] := '{}';
  v_est boolean := false; v_run_code text; v_origin text;
begin
  perform public.assert_writer();
  if p_output_kg is null or p_output_kg <= 0 then raise exception 'Total output harus lebih dari 0 kg.'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Bahan input belum dipilih.'; end if;
  select * into v_p from public.products where id = p_output_product_id;
  if not found then raise exception 'Produk output tidak ditemukan.'; end if;

  v_run_code := public.next_doc_code('RUN-MIX', p_run_date);
  insert into public.production_runs(run_code, run_type, run_date, notes) values (v_run_code, 'REPROCESS', p_run_date, coalesce(p_note,''))
  returning * into v_run;

  for v_l in select * from jsonb_array_elements(p_lines) loop
    v_qty := coalesce((v_l->>'qty_kg')::numeric, 0);
    if v_qty <= 0 then continue; end if;
    select * into v_b from public.batches where id = (v_l->>'batch_id')::uuid for update;
    if not found then raise exception 'Batch bahan tidak ditemukan.'; end if;
    if v_b.role = 'LIVE_RABBIT' then raise exception 'Kelinci hidup harus dipotong dulu (modul Joint Cost).'; end if;
    if v_b.qty_kg < v_qty then
      raise exception 'Stok batch % hanya % kg, dibutuhkan % kg.', v_b.batch_code, round(v_b.qty_kg,3), v_qty;
    end if;
    update public.batches set qty_kg = qty_kg - v_qty where id = v_b.id;
    insert into public.stock_movements(batch_id, move_date, type, delta_kg, unit_cost, ref_type, ref_id, note)
    values (v_b.id, p_run_date, 'PROD_OUT', -v_qty, v_b.unit_cost, 'PRODUCTION', v_run.id, v_run_code || ' - bahan ' || v_p.sku);
    v_total := v_total + v_qty * v_b.unit_cost;
    v_est := v_est or v_b.is_estimate;
    if not v_b.origin = any(v_origins) then v_origins := v_origins || v_b.origin; end if;
    v_inputs := v_inputs || jsonb_build_object('batch_id', v_b.id, 'batch_code', v_b.batch_code, 'name', v_b.material_name,
                                               'origin', v_b.origin, 'qty_kg', v_qty, 'unit_cost', v_b.unit_cost,
                                               'cost', round(v_qty * v_b.unit_cost, 2));
  end loop;
  if jsonb_array_length(v_inputs) = 0 then raise exception 'Semua bahan bernilai 0 kg.'; end if;

  if jsonb_typeof(coalesce(p_extra_costs,'[]'::jsonb)) = 'array' then
    for v_l in select * from jsonb_array_elements(coalesce(p_extra_costs,'[]'::jsonb)) loop
      if coalesce((v_l->>'amount')::numeric,0) < 0 then raise exception 'Biaya tambahan tidak boleh negatif.'; end if;
      v_extra := v_extra + coalesce((v_l->>'amount')::numeric,0);
    end loop;
  end if;

  v_origin := case when array_length(v_origins,1) > 1 then 'MIXED' else 'REPROCESSING' end;
  v_total  := round(v_total + v_extra, 2);

  insert into public.batches(batch_code, product_id, material_name, role, origin, supplier, qty_initial_kg, qty_kg,
                             unit_cost, is_estimate, batch_date, source_run_id, notes)
  values (public.next_doc_code('BCH-MIX', p_run_date), v_p.id, v_p.name, 'PROCESSED', v_origin,
          'Produksi internal ' || v_run_code, p_output_kg, p_output_kg, round(v_total / p_output_kg, 2), v_est,
          p_run_date, v_run.id, coalesce(p_note,''))
  returning * into v_out;
  insert into public.stock_movements(batch_id, move_date, type, delta_kg, unit_cost, ref_type, ref_id, note)
  values (v_out.id, p_run_date, 'PROD_IN', p_output_kg, v_out.unit_cost, 'PRODUCTION', v_run.id, v_run_code || ' - output');

  update public.production_runs
     set inputs = v_inputs, extra_costs = coalesce(p_extra_costs,'[]'::jsonb), total_cost = v_total,
         outputs = jsonb_build_array(jsonb_build_object('batch_id', v_out.id, 'batch_code', v_out.batch_code,
                   'name', v_out.material_name, 'qty_kg', p_output_kg, 'unit_cost', v_out.unit_cost))
   where id = v_run.id returning * into v_run;
  return v_run;
end $$;

-- 6g. KELOLA STAF (admin). Akun login dibuat dulu di Dashboard > Authentication.
create or replace function public.admin_upsert_staff(p_email text, p_full_name text, p_role text, p_active boolean default true)
returns public.staff language plpgsql security definer set search_path = '' as $$
declare v_uid uuid; v_s public.staff;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang boleh mengelola staf.' using errcode = '42501'; end if;
  if p_role not in ('admin','operator','viewer') then raise exception 'Peran tidak valid.'; end if;
  select id into v_uid from auth.users where lower(email) = lower(trim(p_email));
  if v_uid is null then
    raise exception 'Akun % belum ada. Buat dulu di Supabase Dashboard > Authentication > Add user.', p_email;
  end if;
  if v_uid = auth.uid() and (p_role <> 'admin' or not p_active) then
    raise exception 'Anda tidak bisa menurunkan/menonaktifkan akun admin Anda sendiri.';
  end if;
  insert into public.staff(user_id, full_name, email, role, is_active)
  values (v_uid, coalesce(trim(p_full_name),''), lower(trim(p_email)), p_role, p_active)
  on conflict (user_id) do update set full_name = excluded.full_name, role = excluded.role,
                                      is_active = excluded.is_active, email = excluded.email
  returning * into v_s;
  return v_s;
end $$;

-- Hak eksekusi fungsi: tidak untuk anonim
revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_role(), public.is_staff(), public.can_write(), public.is_admin(),
  public.record_purchase(text,text,numeric,numeric,uuid,numeric,text,numeric,int,date,date,text),
  public.record_sale(uuid,text,numeric,numeric,numeric,date,text),
  public.void_sale(uuid,text),
  public.adjust_stock(uuid,numeric,text,text),
  public.post_joint_process(text,uuid,numeric,numeric,text,jsonb,boolean,date,text),
  public.post_reprocess(uuid,numeric,jsonb,jsonb,date,text),
  public.admin_upsert_staff(text,text,text,boolean)
  to authenticated;
revoke execute on function public.next_doc_code(text,date), public.assert_writer(),
  public.tg_audit(), public.tg_set_updated_at() from authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- -----------------------------------------------------------------------------
-- 7. DATA AWAL MINIMAL (bukan data dummy): kategori produk & pengaturan
-- -----------------------------------------------------------------------------
insert into public.categories(name, sort) values
  ('Karkas',1),('Fillet',2),('Daging Olahan',3),('Organ',4),('By-product',5),
  ('Tulang',6),('Tulang Giling',7),('Pet Food',8),('Kelinci Hidup',9);
insert into public.app_settings(key, value) values
  ('company_name', '"PT Jabon Group Nusantara"'),
  ('monthly_output_kg', '0');
