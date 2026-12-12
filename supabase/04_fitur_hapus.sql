-- =============================================================================
--  FITUR HAPUS & URUNGKAN (UNDO) DATA SALAH INPUT
--  - Admin boleh menghapus semua data.
--  - Operator boleh mengurungkan / menghapus data buatannya sendiri yang berumur < 30 menit.
--
--  CARA PAKAI: Supabase Dashboard > SQL Editor > New query > tempel seluruh isi file ini > Run.
--  Jalankan SETELAH 01_schema_lengkap.sql. Aman dijalankan ulang.
--
--  Prinsip: menghapus transaksi juga membereskan stoknya, jadi angka stok tetap benar.
--   - delete_sale            : hapus faktur penjualan, stok dikembalikan ke batch asalnya.
--   - delete_production_run  : hapus hasil potong/deboning/raw mix; batch hasilnya dihapus,
--                              stok bahan baku dikembalikan.
--   - delete_batch           : hapus batch pembelian/stok awal. Bila batch itu hasil produksi,
--                              yang dihapus adalah seluruh produksi tersebut.
--   Penghapusan ditolak bila data sudah dipakai transaksi berikutnya (misal batch sudah terjual):
--   hapus transaksi yang lebih baru dulu. Semua penghapusan tetap tercatat di audit log.
-- =============================================================================

-- 0. Siapa yang boleh menghapus/mengurungkan sebuah data
create or replace function public.can_undo(p_created_by uuid, p_created_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or (public.can_write() and p_created_by = auth.uid() and p_created_at > now() - interval '30 minutes');
$$;

-- 1. SKU yang masih dipakai batch stok tidak boleh dihapus (pakai Arsip).
create or replace function public.tg_product_delete_guard()
returns trigger language plpgsql set search_path = '' as $$
declare v text;
begin
  select string_agg(batch_code, ', ') into v
    from (select batch_code from public.batches where product_id = old.id order by batch_date desc limit 3) x;
  if v is not null then
    raise exception 'SKU % masih dipakai batch stok (%). Hapus batch-nya dulu, atau arsipkan SKU ini.', old.sku, v;
  end if;
  return old;
end $$;

drop trigger if exists product_delete_guard on public.products;
create trigger product_delete_guard before delete on public.products
  for each row execute function public.tg_product_delete_guard();

-- 2. HAPUS PENJUALAN
create or replace function public.delete_sale(p_sale_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_s public.sales;
begin
  select * into v_s from public.sales where id = p_sale_id for update;
  if not found then raise exception 'Penjualan tidak ditemukan (mungkin sudah dihapus).'; end if;
  if not public.can_undo(v_s.created_by, v_s.created_at) then
    raise exception 'Hanya admin, atau pembuat data dalam 30 menit terakhir, yang boleh menghapus data ini.' using errcode = '42501';
  end if;
  if v_s.status = 'POSTED' then
    update public.batches set qty_kg = qty_kg + v_s.qty_kg where id = v_s.batch_id;
  end if;
  delete from public.stock_movements where ref_id = v_s.id and ref_type in ('SALE','SALE_VOID');
  delete from public.sales where id = v_s.id;
  return v_s.invoice_no;
end $$;

-- 3. HAPUS HASIL PRODUKSI (potong / deboning / raw mix)
create or replace function public.delete_production_run(p_run_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_r public.production_runs; v_block text;
begin
  select * into v_r from public.production_runs where id = p_run_id for update;
  if not found then raise exception 'Data produksi tidak ditemukan (mungkin sudah dihapus).'; end if;
  if not public.can_undo(v_r.created_by, v_r.created_at) then
    raise exception 'Hanya admin, atau pembuat data dalam 30 menit terakhir, yang boleh menghapus data ini.' using errcode = '42501';
  end if;

  select string_agg(b.batch_code, ', ') into v_block
    from public.batches b
   where b.source_run_id = v_r.id
     and (exists (select 1 from public.sales s where s.batch_id = b.id)
          or exists (select 1 from public.stock_movements m where m.batch_id = b.id and m.type = 'PROD_OUT'));
  if v_block is not null then
    raise exception 'Hasil produksi % sudah terjual / dipakai lagi (batch %). Hapus dulu penjualan atau produksi lanjutannya.',
      v_r.run_code, v_block;
  end if;

  -- kembalikan stok bahan baku yang dipakai produksi ini
  update public.batches b set qty_kg = b.qty_kg + x.kg
    from (select batch_id, -sum(delta_kg) as kg from public.stock_movements
           where ref_id = v_r.id and ref_type = 'PRODUCTION' and type = 'PROD_OUT'
           group by batch_id) x
   where b.id = x.batch_id;
  delete from public.stock_movements where ref_id = v_r.id and ref_type = 'PRODUCTION' and type = 'PROD_OUT';

  -- hapus batch hasil produksi beserta mutasinya
  delete from public.stock_movements where batch_id in (select id from public.batches where source_run_id = v_r.id);
  delete from public.batches where source_run_id = v_r.id;
  delete from public.production_runs where id = v_r.id;
  return v_r.run_code;
end $$;

-- 4. HAPUS BATCH STOK
create or replace function public.delete_batch(p_batch_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_b public.batches; v_block text;
begin
  select * into v_b from public.batches where id = p_batch_id for update;
  if not found then raise exception 'Batch tidak ditemukan (mungkin sudah dihapus).'; end if;

  if v_b.source_run_id is not null then
    return public.delete_production_run(v_b.source_run_id);
  end if;
  if not public.can_undo(v_b.created_by, v_b.created_at) then
    raise exception 'Hanya admin, atau pembuat data dalam 30 menit terakhir, yang boleh menghapus data ini.' using errcode = '42501';
  end if;

  select string_agg(invoice_no, ', ') into v_block from public.sales where batch_id = v_b.id;
  if v_block is not null then
    raise exception 'Batch % sudah dipakai di penjualan %. Hapus penjualannya dulu.', v_b.batch_code, v_block;
  end if;
  select string_agg(distinct coalesce(r.run_code, 'produksi'), ', ') into v_block
    from public.stock_movements m left join public.production_runs r on r.id = m.ref_id
   where m.batch_id = v_b.id and m.type = 'PROD_OUT';
  if v_block is not null then
    raise exception 'Batch % sudah dipakai sebagai bahan produksi (%). Hapus batch hasil produksinya dulu.', v_b.batch_code, v_block;
  end if;

  delete from public.stock_movements where batch_id = v_b.id;
  delete from public.batches where id = v_b.id;
  return v_b.batch_code;
end $$;

-- Snapshot HPP: admin, atau pembuatnya dalam 30 menit (untuk urungkan)
drop policy if exists hpp_snapshots_delete on public.hpp_snapshots;
create policy hpp_snapshots_delete on public.hpp_snapshots for delete to authenticated
  using (public.can_undo(created_by, created_at));

revoke execute on function public.can_undo(uuid, timestamptz), public.delete_sale(uuid), public.delete_production_run(uuid),
  public.delete_batch(uuid), public.tg_product_delete_guard() from public, anon;
grant execute on function public.can_undo(uuid, timestamptz), public.delete_sale(uuid), public.delete_production_run(uuid),
  public.delete_batch(uuid) to authenticated;

select 'Fitur hapus & urungkan siap dipakai.' as status;
