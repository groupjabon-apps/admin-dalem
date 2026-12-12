// Uji skema + RLS + RPC di PGlite (Postgres lokal) dengan stub lingkungan Supabase.
// Jalankan: node supabase/test/uji_skema.mjs
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ', m); } else { fail++; console.log('  GAGAL', m); } };

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema extensions;
  grant usage on schema public, extensions to anon, authenticated;
  create table auth.users(id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  set search_path = public, extensions;
`);
await db.exec(readFileSync(join(here, '..', '01_schema_lengkap.sql'), 'utf8'));
console.log('Skema berhasil dijalankan.');

const U = { A: '00000000-0000-0000-0000-00000000000a', O: '00000000-0000-0000-0000-00000000000b',
            V: '00000000-0000-0000-0000-00000000000c', X: '00000000-0000-0000-0000-00000000000d' };
await db.exec(`insert into auth.users values
  ('${U.A}','admin@jabon.id'),('${U.O}','operator@jabon.id'),('${U.V}','viewer@jabon.id'),('${U.X}','orang.luar@gmail.com');`);
await db.exec(readFileSync(join(here, '..', '02_jadikan_admin_pertama.sql'), 'utf8').replaceAll('EMAIL_ADMIN@DOMAIN.COM', 'admin@jabon.id'));

async function as(who, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who ? U[who] : ''}', false);`);
  await db.exec(who ? 'set role authenticated' : 'set role anon');
  try { const r = await db.query(sql, params); return { rows: r.rows }; }
  catch (e) { return { error: e.message }; }
  finally { await db.exec('reset role'); }
}

console.log('\n1) Orang tanpa login / bukan staf');
ok((await as(null, 'select * from products')).error, 'anon tidak bisa membaca products');
ok((await as(null, `select record_sale(null,'x',1,1)`)).error, 'anon tidak bisa memanggil RPC');
ok((await as('X', 'select * from categories')).rows?.length === 0, 'user login non-staf melihat 0 kategori');
ok((await as('X', `insert into categories(name) values ('hack')`)).error, 'user non-staf tidak bisa menambah data');
ok((await as('X', `insert into staff(user_id, role) values ('${U.X}','admin')`)).error, 'user non-staf tidak bisa menjadikan diri admin');
ok((await as('X', `select admin_upsert_staff('orang.luar@gmail.com','x','admin')`)).error, 'user non-staf tidak bisa memanggil admin_upsert_staff');

console.log('\n2) Admin mengisi master data');
ok((await as('A', `select admin_upsert_staff('operator@jabon.id','Operator','operator')`)).rows, 'admin menambah operator');
ok((await as('A', `select admin_upsert_staff('viewer@jabon.id','Viewer','viewer')`)).rows, 'admin menambah viewer');
ok((await as('A', `select admin_upsert_staff('admin@jabon.id','Admin','viewer')`)).error, 'admin tidak bisa menurunkan dirinya sendiri');
const cat = (await as('A', `select id from categories where name='Karkas'`)).rows[0].id;
const prod = (await as('A', `insert into products(sku,name,category_id,selling_price) values
  ('RF-KRK-0910','Karkas Kelinci 0,9-1 kg',${cat},95000),('RF-MIX-RAW','Raw Mix Pet',${cat},112000),
  ('RF-ORG-HATI','Hati Kelinci',${cat},75000) returning id, sku`)).rows;
ok(prod?.length === 3, 'admin menambah 3 produk');
const P = Object.fromEntries(prod.map(r => [r.sku, r.id]));
ok((await as('A', `insert into products(sku,name) values ('rf-kecil','x')`)).error, 'SKU huruf kecil ditolak');
const tp = (await as('A', `insert into trading_prices(code,product_name,product_id,role,price_per_kg) values
  ('RF-KRK-KA1','Karkas KA1','${P['RF-KRK-0910']}','CARCASS',90000) returning id`)).rows[0].id;
ok(tp, 'admin menambah harga trading');
ok((await as('A', `insert into rabbit_tiers(category,min_kg,max_kg,label,price_per_kg) values
  ('PEDAGING',1.9,2.3,'1.9-2.3 kg',46000),('PEDAGING',2.31,99,'>2.31 kg',47500)`)).rows, 'admin menambah tier');
ok((await as('A', `insert into rabbit_tiers(category,min_kg,max_kg,price_per_kg) values ('PEDAGING',2.0,2.5,1)`)).error,
   'tier yang tumpang tindih ditolak');
ok((await as('O', `insert into products(sku,name) values ('RF-X','x')`)).error, 'operator tidak bisa mengubah master data');
ok((await as('O', `update products set selling_price = 1`)).rows !== undefined &&
   (await as('A', `select count(*)::int c from products where selling_price = 1`)).rows[0].c === 0,
   'update harga oleh operator tidak berpengaruh (0 baris)');

console.log('\n3) Operator mencatat transaksi');
const b1 = (await as('O', `select * from record_purchase('TRADING','CV Mitra',180,90000,'${tp}')`)).rows?.[0];
ok(b1 && Number(b1.unit_cost) === 90500 && b1.batch_code.startsWith('BCH-TRD-'), `pembelian trading -> ${b1?.batch_code}, unit cost ${b1?.unit_cost}`);
const b2 = (await as('O', `select * from record_purchase('LIVE_RABBIT','Mitra Ciampea',84,0,null,null,'PEDAGING',2.1,40)`)).rows?.[0];
ok(b2 && Number(b2.unit_cost) === 46000, `pembelian kelinci hidup -> tier 46.000/kg (${b2?.unit_cost})`);
ok((await as('O', `select record_purchase('LIVE_RABBIT','x',10,0,null,null,'LOKAL',2.1,5)`)).error?.includes('tidak masuk tier'),
   'bobot di luar tier ditolak dengan pesan jelas');
const runR = (await as('O', `select * from post_joint_process('SLAUGHTER','${b2.id}',84,100000,'NRV',
  '[{"name":"Karkas","qty_kg":52.08,"market_price":90000,"sellable":true,"role":"CARCASS","product_id":"${P['RF-KRK-0910']}"},
    {"name":"Hati","qty_kg":2.1,"market_price":75000,"sellable":true,"role":"ORGAN","product_id":"${P['RF-ORG-HATI']}"},
    {"name":"Darah","qty_kg":1.68,"market_price":0,"sellable":false}]'::jsonb)`));
if (runR.error) console.log('  ERR', runR.error);
const run = runR.rows?.[0];
ok(run && Number(run.total_cost) === 84 * 46000 + 100000, `potong 40 ekor -> joint cost ${run?.total_cost}`);
const outSum = (await as('O', `select sum(qty_initial_kg*unit_cost)::numeric s from batches where source_run_id='${run?.id}'`)).rows?.[0]?.s;
ok(Math.abs(Number(outSum) - Number(run?.total_cost)) < 2, `seluruh joint cost terserap ke output (${outSum})`);
const liveLeft = (await as('O', `select qty_kg from batches where id='${b2.id}'`)).rows[0].qty_kg;
ok(Number(liveLeft) === 0, 'stok kelinci hidup berkurang menjadi 0');
const hati = (await as('O', `select id from batches where source_run_id='${run.id}' and role='ORGAN'`)).rows[0].id;
const mix = (await as('O', `select * from post_reprocess('${P['RF-MIX-RAW']}',20,
  '[{"batch_id":"${b1.id}","qty_kg":18},{"batch_id":"${hati}","qty_kg":2}]'::jsonb,
  '[{"name":"Kemasan","amount":15000}]'::jsonb)`)).rows?.[0];
ok(mix && mix.outputs?.[0]?.batch_code?.startsWith('BCH-MIX-'), `reproses Raw Mix 20 kg -> ${mix?.outputs?.[0]?.batch_code} @ ${mix?.outputs?.[0]?.unit_cost}/kg`);
ok((await as('O', `select post_reprocess('${P['RF-MIX-RAW']}',1,'[{"batch_id":"${hati}","qty_kg":999}]'::jsonb)`)).error?.includes('Stok batch'),
   'reproses melebihi stok ditolak');
const sale = (await as('O', `select * from record_sale('${b1.id}','Resto Nusantara',50,105000,10000)`)).rows?.[0];
ok(sale && Number(sale.revenue) === 50 * 105000 - 10000 && Number(sale.unit_cogs) === 90500 && sale.invoice_no.startsWith('INV-'),
   `penjualan ${sale?.invoice_no}: omzet ${sale?.revenue}, HPP/kg ${sale?.unit_cogs}`);
ok((await as('O', `select record_sale('${b1.id}','x',99999,1)`)).error?.includes('tidak cukup'), 'penjualan melebihi stok ditolak');
ok((await as('O', `update batches set qty_kg = 9999 where id='${b1.id}'`)).error, 'operator tidak bisa mengubah stok langsung');
ok((await as('O', `delete from sales`)).error, 'operator tidak bisa menghapus penjualan');
ok((await as('O', `select void_sale('${sale.id}','salah input')`)).error, 'operator tidak bisa membatalkan penjualan');
ok((await as('O', `update staff set role='admin' where user_id='${U.O}'`)).error, 'operator tidak bisa menaikkan perannya');
ok((await as('O', `select * from audit_log`)).rows?.length === 0, 'operator tidak bisa membaca audit log');
ok((await as('O', `select adjust_stock('${b1.id}',-1.5,'WASTE','susut freezer')`)).rows, 'operator mencatat susut');

console.log('\n4) Viewer & admin');
ok((await as('V', `select * from batches`)).rows?.length >= 5, 'viewer bisa melihat batch');
ok((await as('V', `select record_sale('${b1.id}','x',1,1)`)).error, 'viewer tidak bisa mencatat penjualan');
ok((await as('V', `insert into hpp_snapshots(sku_code) values ('x')`)).error, 'viewer tidak bisa menyimpan snapshot');
ok((await as('O', `insert into hpp_snapshots(sku_code, total_hpp) values ('RF-MIX-RAW', 1000)`)).rows, 'operator menyimpan snapshot HPP');
const before = Number((await as('A', `select qty_kg from batches where id='${b1.id}'`)).rows[0].qty_kg);
ok((await as('A', `select void_sale('${sale.id}','salah input pelanggan')`)).rows, 'admin membatalkan penjualan');
const after = Number((await as('A', `select qty_kg from batches where id='${b1.id}'`)).rows[0].qty_kg);
ok(after - before === 50, 'stok kembali +50 kg setelah pembatalan');
ok((await as('A', `select count(*)::int c from audit_log`)).rows[0].c > 10, 'audit log mencatat perubahan');
const stock = (await as('V', `select sku, qty_kg, avg_cost_per_kg from v_stock_by_product order by sku`)).rows;
ok(stock?.length === 3, 'view stok per produk: ' + stock.map(s => `${s.sku}=${Number(s.qty_kg)}kg@${s.avg_cost_per_kg}`).join(', '));
const mv = (await as('V', `select type, count(*)::int c from stock_movements group by type order by type`)).rows;
console.log('  mutasi:', mv.map(m => `${m.type}:${m.c}`).join(' '));

console.log('\n5) Hapus data salah input (04_fitur_hapus.sql)');
await db.exec('reset role');
await db.exec(readFileSync(join(here, '..', '04_fitur_hapus.sql'), 'utf8'));
const qty = async (id) => Number((await as('A', `select qty_kg from batches where id='${id}'`)).rows[0]?.qty_kg ?? NaN);
const mixB = (await as('A', `select id from batches where batch_code='${mix.outputs[0].batch_code}'`)).rows[0].id;
const karkas = (await as('A', `select id from batches where source_run_id='${run.id}' and role='CARCASS'`)).rows[0].id;
await db.exec(`reset role; update sales set created_at = now() - interval '2 hours' where id='${sale.id}'`);
ok((await as('O', `select delete_sale('${sale.id}')`)).error?.includes('Hanya admin'), 'operator tidak bisa menghapus data lama / buatan orang lain');
const bO = (await as('O', `select * from record_purchase('TRADING','Salah Input',5,0,'${tp}')`)).rows[0];
ok((await as('V', `select delete_batch('${bO.id}')`)).error, 'viewer tidak bisa mengurungkan');
await db.exec(`reset role; update batches set created_at = now() - interval '31 minutes' where id='${bO.id}'`);
ok((await as('O', `select delete_batch('${bO.id}')`)).error?.includes('30 menit'), 'operator tidak bisa urungkan setelah 30 menit');
await db.exec(`reset role; update batches set created_at = now() where id='${bO.id}'`);
ok((await as('O', `select delete_batch('${bO.id}')`)).rows, 'operator bisa urungkan pembelian buatannya (< 30 menit)');
const snO = (await as('O', `insert into hpp_snapshots(sku_code) values ('UNDO') returning id`)).rows[0].id;
const delSn = await as('O', `delete from hpp_snapshots where id='${snO}' returning id`);
ok(delSn.rows?.length === 1, 'operator bisa urungkan snapshot buatannya ' + (delSn.error || JSON.stringify(delSn.rows)));
ok((await as('V', `select delete_batch('${b1.id}')`)).error?.includes('Hanya admin'), 'viewer tidak bisa menghapus');
ok((await as('A', `select delete_batch('${b1.id}')`)).error?.includes('penjualan'), 'batch yang sudah terjual ditolak, minta hapus penjualan dulu');
ok((await as('A', `select delete_batch('${b2.id}')`)).error?.includes('bahan produksi'), 'batch yang sudah dipotong ditolak');
ok((await as('A', `select delete_production_run('${run.id}')`)).error?.includes('dipakai lagi'), 'produksi yang hasilnya dipakai Raw Mix ditolak');
ok((await as('A', `delete from products where sku='RF-KRK-0910' returning id`)).error?.includes('masih dipakai'), 'SKU yang masih punya batch ditolak');
const s2 = (await as('O', `select * from record_sale('${mixB}','PawFresh',5,118000)`)).rows[0];
const mixBefore = await qty(mixB);
ok((await as('A', `select delete_sale('${s2.id}') r`)).rows?.[0]?.r === s2.invoice_no, `hapus penjualan ${s2.invoice_no}`);
ok(await qty(mixB) === mixBefore + 5, 'stok Raw Mix kembali +5 kg');
const b1Before = await qty(b1.id);
ok((await as('A', `select delete_sale('${sale.id}')`)).rows, 'hapus penjualan yang sudah dibatalkan');
ok(await qty(b1.id) === b1Before, 'stok tidak dobel saat menghapus penjualan batal');
const hatiBefore = await qty(hati);
ok((await as('A', `select delete_batch('${mixB}') r`)).rows?.[0]?.r?.startsWith('RUN-') !== false, 'hapus batch Raw Mix = hapus produksinya');
ok(Number.isNaN(await qty(mixB)), 'batch Raw Mix hilang');
ok(await qty(b1.id) === b1Before + 18 && await qty(hati) === hatiBefore + 2, 'bahan baku Raw Mix kembali (18 kg + 2 kg)');
ok((await as('A', `select delete_batch('${karkas}')`)).rows, 'hapus batch karkas = hapus hasil potong');
ok(await qty(b2.id) === 84 && Number.isNaN(await qty(hati)), 'kelinci hidup kembali 84 kg, semua output potong terhapus');
ok((await as('A', `select delete_batch('${b1.id}')`)).rows && Number.isNaN(await qty(b1.id)), 'batch pembelian salah input terhapus');
ok((await as('A', `delete from products where sku='RF-KRK-0910' returning id`)).rows?.length === 1, 'SKU tanpa batch bisa dihapus');
const incons = (await as('A', `select b.batch_code from batches b left join stock_movements m on m.batch_id=b.id
  group by b.id having b.qty_kg <> coalesce(sum(m.delta_kg),0)`)).rows;
ok(incons.length === 0, 'stok semua batch tetap = jumlah mutasinya ' + JSON.stringify(incons));
ok((await as('A', `select count(*)::int c from production_runs`)).rows[0].c === 0, 'data produksi ikut terhapus');
ok((await as('A', `select count(*)::int c from audit_log where action='DELETE' and table_name='batches' and old_data is not null`)).rows?.[0]?.c === 5,
   'penghapusan batch tercatat di audit log (data lama tersimpan)');

console.log(`\nHasil: ${pass} lolos, ${fail} gagal`);
process.exit(fail ? 1 : 0);
