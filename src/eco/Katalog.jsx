import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Eye, EyeOff, Star } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData } from '../lib/store';
import { idr, fmtNum, n } from '../lib/format';
import { Card, Btn, Badge, Empty, Field, Input, NumInput, Select, Modal, Note, Spinner, TableWrap, Tabs, Toggle, useToast } from '../components/ui';
import { ImagesField, Textarea, publicUrl, slugify, useRows } from './shared';

const KIND = [{ value: 'FRESH', label: 'Daging & olahan' }, { value: 'LIVE', label: 'Bibit hidup' }, { value: 'SUPPLY', label: 'Pakan & perlengkapan' }];
const STORAGE = [{ value: 'FROZEN', label: 'Beku' }, { value: 'CHILLED', label: 'Dingin' }, { value: 'AMBIENT', label: 'Suhu ruang' }, { value: 'LIVE', label: 'Hidup' }];
const UNIT = ['kg', 'pack', 'ekor', 'pcs'].map((u) => ({ value: u, label: u }));
const ICONS = ['carcass', 'fillet', 'sausage', 'organ', 'paw', 'bone', 'rabbit', 'feed', 'package'].map((v) => ({ value: v, label: v }));

export default function Katalog() {
  const [tab, setTab] = useState('produk');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'produk', label: 'Produk di aplikasi' }, { value: 'kategori', label: 'Kategori toko' }]} />
      {tab === 'produk' ? <Produk /> : <Kategori />}
    </div>
  );
}

function Produk() {
  const { products, batches, canWrite, isAdmin } = useData();
  const toast = useToast();
  const items = useRows((s) => s.from('catalog_items').select('*').order('sort').order('title'));
  const cats = useRows((s) => s.from('shop_categories').select('*').order('sort'));
  const [edit, setEdit] = useState(null);
  const productById = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const stockOf = (it) => it.stock_mode === 'MANUAL' ? n(it.stock_manual)
    : batches.filter((b) => b.product_id === it.product_id && b.role !== 'LIVE_RABBIT').reduce((s, b) => s + n(b.qty_kg), 0);

  const patch = async (it, p) => {
    const { error } = await supabase.from('catalog_items').update(p).eq('id', it.id);
    if (error) return toast(errMsg(error), 'error');
    items.reload();
  };
  const remove = async (it) => {
    if (!window.confirm(`Hapus "${it.title}" dari aplikasi? (Riwayat pesanan tetap aman)`)) return;
    const { error } = await supabase.from('catalog_items').delete().eq('id', it.id);
    if (error) return toast(errMsg(error), 'error');
    toast('Produk dihapus dari katalog'); items.reload();
  };

  return (
    <Card pad={false} title="Produk yang tampil di aplikasi customer"
      subtitle="Harga mengikuti Master Data (harga jual SKU) kecuali diisi harga khusus. Stok tampil = stok batch − pesanan yang belum diproses."
      actions={canWrite && <Btn icon={Plus} onClick={() => setEdit({})}>Tambah produk</Btn>}>
      {items.error && <div className="p-4"><Note tone="error">{items.error}</Note></div>}
      {!items.rows ? <Spinner /> : !items.rows.length ? <Empty title="Katalog masih kosong" text="Tambahkan SKU dari Master Data agar bisa dibeli lewat aplikasi." /> : (
        <TableWrap max="640px"><table className="tbl">
          <thead><tr><th>Produk</th><th>SKU sumber</th><th className="r">Harga</th><th className="r">Stok</th><th>Status</th><th /></tr></thead>
          <tbody>{items.rows.map((it) => {
            const p = productById[it.product_id];
            const price = it.price_override ?? p?.selling_price;
            return (
              <tr key={it.id}>
                <td><div className="flex items-center gap-2.5">
                  {it.images?.[0] ? <img src={publicUrl(it.images[0])} alt="" className="h-10 w-10 rounded-md object-cover border border-line" /> : <div className="h-10 w-10 rounded-md bg-mint" />}
                  <div><div className="font-medium">{it.title}</div><div className="text-[12px] text-muted">/{it.slug} · {KIND.find((k) => k.value === it.kind)?.label}</div></div>
                </div></td>
                <td>{p ? `${p.sku}` : it.stock_mode === 'MANUAL' ? <span className="text-muted">Stok manual</span> : <Badge tone="red">SKU hilang</Badge>}</td>
                <td className="r num">{price != null ? idr(price) : <Badge tone="red">Belum ada</Badge>}<div className="text-[11.5px] text-muted">/{it.unit}{it.price_override != null ? ' · khusus' : ''}</div></td>
                <td className="r num">{fmtNum(stockOf(it))}</td>
                <td className="space-x-1">{it.is_published ? <Badge tone="green">Tayang</Badge> : <Badge>Draft</Badge>}{it.is_featured && <Badge tone="yellow">Unggulan</Badge>}{it.is_preorder && <Badge tone="blue">PO</Badge>}</td>
                <td className="r whitespace-nowrap">{canWrite && <>
                  <Btn size="icon" variant="ghost" icon={it.is_published ? EyeOff : Eye} aria-label="Tayang/sembunyi" onClick={() => patch(it, { is_published: !it.is_published })} />
                  <Btn size="icon" variant="ghost" icon={Star} aria-label="Unggulan" onClick={() => patch(it, { is_featured: !it.is_featured })} />
                  <Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setEdit(it)} />
                  {isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => remove(it)} />}
                </>}</td>
              </tr>);
          })}</tbody></table></TableWrap>
      )}
      {edit && <ItemForm item={edit} cats={cats.rows || []} products={products} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); items.reload(); }} />}
    </Card>
  );
}

function ItemForm({ item, cats, products, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({
    product_id: '', category_id: '', kind: 'FRESH', title: '', slug: '', subtitle: '', description: '', unit: 'kg', qty_step: 0.5, min_qty: 0.5, max_qty: 30,
    price_override: '', compare_price: '', storage: 'FROZEN', stock_mode: 'BATCH', stock_manual: 0, images: [], attrs: '', is_preorder: false,
    is_published: false, is_featured: false, sort: 0, ...item,
    ...(item.id ? { attrs: Object.entries(item.attributes || {}).map(([k, v]) => `${k}: ${v}`).join('\n'), price_override: item.price_override ?? '', compare_price: item.compare_price ?? '', category_id: item.category_id ?? '', product_id: item.product_id ?? '' } : {}),
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const pick = (id) => {
    const p = products.find((x) => x.id === id);
    setF((x) => ({ ...x, product_id: id, ...(p && !x.title ? { title: p.name, slug: slugify(p.name) } : {}) }));
  };
  const save = async () => {
    setBusy(true);
    const attributes = Object.fromEntries(f.attrs.split('\n').map((l) => l.split(':')).filter((a) => a.length >= 2 && a[0].trim())
      .slice(0, 12).map(([k, ...v]) => [k.trim().toLowerCase().replace(/\s+/g, '_').slice(0, 30), v.join(':').trim().slice(0, 80)]));
    const row = {
      product_id: f.product_id || null, category_id: f.category_id ? Number(f.category_id) : null, kind: f.kind, title: f.title.trim(), slug: slugify(f.slug || f.title),
      subtitle: f.subtitle.trim(), description: f.description.trim(), unit: f.unit, qty_step: n(f.qty_step), min_qty: n(f.min_qty), max_qty: n(f.max_qty),
      price_override: f.price_override === '' ? null : n(f.price_override), compare_price: f.compare_price === '' ? null : n(f.compare_price),
      storage: f.storage, stock_mode: f.stock_mode, stock_manual: n(f.stock_manual), images: f.images, attributes, is_preorder: f.is_preorder,
      is_published: f.is_published, is_featured: f.is_featured, sort: Math.round(n(f.sort)),
    };
    const { error } = item.id ? await supabase.from('catalog_items').update(row).eq('id', item.id) : await supabase.from('catalog_items').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Katalog disimpan'); onSaved();
  };
  return (
    <Modal open wide onClose={onClose} title={item.id ? 'Ubah produk aplikasi' : 'Tambah produk aplikasi'}
      footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={!f.title.trim() || (f.stock_mode === 'BATCH' && !f.product_id)}>Simpan</Btn></>}>
      <div className="grid md:grid-cols-2 gap-3">
        <Field label="Sumber stok">
          <Select value={f.stock_mode} onChange={set('stock_mode')} options={[{ value: 'BATCH', label: 'Batch dari Inventory (otomatis)' }, { value: 'MANUAL', label: 'Stok manual (pakan, alat, bibit)' }]} />
        </Field>
        <Field label="SKU Master Data" hint={f.stock_mode === 'BATCH' ? 'Wajib untuk stok batch' : 'Opsional (untuk harga)'}>
          <Select value={f.product_id} onChange={(e) => pick(e.target.value)} placeholder="— pilih SKU —" options={products.filter((p) => p.status === 'ACTIVE').map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }))} />
        </Field>
        <Field label="Judul di aplikasi"><Input maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value, slug: item.id ? f.slug : slugify(e.target.value) })} /></Field>
        <Field label="Slug (alamat)"><Input maxLength={80} value={f.slug} onChange={set('slug')} /></Field>
        <Field label="Subjudul"><Input maxLength={160} value={f.subtitle} onChange={set('subtitle')} placeholder="contoh: Isi 4 potong, vakum" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Jenis"><Select value={f.kind} onChange={set('kind')} options={KIND} /></Field>
          <Field label="Kategori"><Select value={f.category_id} onChange={set('category_id')} placeholder="—" options={cats.map((c) => ({ value: c.id, label: c.name }))} /></Field>
        </div>
        <div className="grid grid-cols-4 gap-2 md:col-span-2">
          <Field label="Satuan"><Select value={f.unit} onChange={set('unit')} options={UNIT} /></Field>
          <Field label="Kelipatan"><NumInput value={f.qty_step} onChange={set('qty_step')} /></Field>
          <Field label="Min"><NumInput value={f.min_qty} onChange={set('min_qty')} /></Field>
          <Field label="Maks"><NumInput value={f.max_qty} onChange={set('max_qty')} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Harga khusus app" hint="Kosongkan = harga jual SKU"><NumInput value={f.price_override} onChange={set('price_override')} /></Field>
          <Field label="Harga coret"><NumInput value={f.compare_price} onChange={set('compare_price')} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Penyimpanan"><Select value={f.storage} onChange={set('storage')} options={STORAGE} /></Field>
          {f.stock_mode === 'MANUAL' ? <Field label="Stok manual"><NumInput value={f.stock_manual} onChange={set('stock_manual')} /></Field>
            : <Field label="Urutan"><NumInput value={f.sort} onChange={set('sort')} /></Field>}
        </div>
        <Field label="Deskripsi" className="md:col-span-2"><Textarea maxLength={4000} value={f.description} onChange={set('description')} /></Field>
        <Field label="Spesifikasi (satu per baris, format nama: nilai)" className="md:col-span-2"><Textarea className="min-h-[70px]" value={f.attrs} onChange={set('attrs')} placeholder={'berat_per_ekor: 0,9–1 kg\nkemasan: vakum'} /></Field>
        <Field label="Foto (maks 8, otomatis dikompres)" className="md:col-span-2"><ImagesField value={f.images} onChange={set('images')} folder="catalog" /></Field>
        <div className="md:col-span-2 flex flex-wrap gap-5">
          <Toggle checked={f.is_published} onChange={set('is_published')} label="Tayang di aplikasi" />
          <Toggle checked={f.is_featured} onChange={set('is_featured')} label="Produk unggulan (Beranda)" />
          <Toggle checked={f.is_preorder} onChange={set('is_preorder')} label="Pre-order (boleh dipesan walau stok 0)" />
        </div>
      </div>
    </Modal>
  );
}

function Kategori() {
  const { canWrite, isAdmin } = useData();
  const toast = useToast();
  const { rows, reload } = useRows((s) => s.from('shop_categories').select('*').order('sort'));
  const [f, setF] = useState({ name: '', icon: 'package', sort: 0 });
  const add = async () => {
    const { error } = await supabase.from('shop_categories').insert({ name: f.name.trim(), icon: f.icon, sort: Math.round(n(f.sort)) });
    if (error) return toast(errMsg(error), 'error');
    setF({ name: '', icon: 'package', sort: 0 }); reload();
  };
  const upd = async (c, p) => { const { error } = await supabase.from('shop_categories').update(p).eq('id', c.id); if (error) toast(errMsg(error), 'error'); reload(); };
  const del = async (c) => { if (!window.confirm(`Hapus kategori ${c.name}?`)) return; const { error } = await supabase.from('shop_categories').delete().eq('id', c.id); if (error) toast(errMsg(error), 'error'); reload(); };
  return (
    <Card pad={false} title="Kategori toko di aplikasi">
      {canWrite && <div className="flex flex-wrap gap-2 items-end p-4 border-b border-line">
        <Field label="Nama"><Input maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Ikon"><Select value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} options={ICONS} /></Field>
        <Field label="Urutan"><NumInput className="w-20" value={f.sort} onChange={(v) => setF({ ...f, sort: v })} /></Field>
        <Btn icon={Plus} onClick={add} disabled={!f.name.trim()}>Tambah</Btn>
      </div>}
      {!rows ? <Spinner /> : <table className="tbl"><thead><tr><th>Nama</th><th>Ikon</th><th>Urutan</th><th>Aktif</th><th /></tr></thead>
        <tbody>{rows.map((c) => <tr key={c.id}><td className="font-medium">{c.name}</td><td>{c.icon}</td><td>{c.sort}</td>
          <td><Toggle checked={c.is_active} disabled={!canWrite} onChange={(v) => upd(c, { is_active: v })} label="" /></td>
          <td className="r">{isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => del(c)} />}</td></tr>)}</tbody></table>}
    </Card>
  );
}
