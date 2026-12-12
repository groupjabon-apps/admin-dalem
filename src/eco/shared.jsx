// Komponen & helper bersama untuk modul "Aplikasi Jabon" (pesanan, katalog, akademi, dll).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { cx } from '../components/ui';

export const ORDER_STATUS = {
  PENDING_PAYMENT: ['Menunggu bayar', 'yellow'],
  WAITING_VERIFICATION: ['Cek bukti bayar', 'blue'],
  PAID: ['Dibayar', 'green'],
  PROCESSING: ['Disiapkan', 'green'],
  SHIPPED: ['Dikirim', 'gray'],
  READY_PICKUP: ['Siap diambil', 'gray'],
  COMPLETED: ['Selesai', 'green'],
  CANCELLED: ['Dibatalkan', 'red'],
};
export const PAID_STATUSES = ['PAID', 'PROCESSING', 'SHIPPED', 'READY_PICKUP', 'COMPLETED'];

// Ambil semua baris (Supabase membatasi 1000 baris per permintaan).
export async function fetchAll(build, max = 50000) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build(supabase).range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export function useRows(build, deps = []) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const { data, error: e } = await build(supabase);
    if (e) setError(errMsg(e)); else { setError(''); setRows(data || []); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { rows, error, reload: load, setRows };
}

export const Textarea = ({ className, ...p }) => <textarea {...p} className={cx('inp min-h-[90px] py-2 leading-relaxed', className)} />;

export const publicUrl = (path) => (path ? supabase.storage.from('public-media').getPublicUrl(path).data.publicUrl : '');

export function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';
}

// Kompres gambar di browser (maks 1600px, JPEG/WebP) lalu unggah ke bucket publik.
async function compress(file, max = 1600) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Format gambar harus JPG, PNG, atau WebP.');
  const bmp = await createImageBitmap(file);
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
  if (!blob || blob.size > 3 * 1024 * 1024) throw new Error('Gambar terlalu besar (maks 3 MB setelah kompres).');
  return blob;
}
export async function uploadPublic(file, folder) {
  const blob = await compress(file);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from('public-media').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(errMsg(error));
  return path;
}

export function ImagesField({ value = [], onChange, folder, max = 8, single }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ref = useRef(null);
  const list = single ? (value ? [value] : []) : value;
  const add = async (files) => {
    setErr(''); setBusy(true);
    try {
      const out = [];
      for (const f of [...files].slice(0, max - list.length)) out.push(await uploadPublic(f, folder));
      onChange(single ? out[0] : [...list, ...out]);
    } catch (e) { setErr(e.message); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  };
  const remove = (p) => onChange(single ? '' : list.filter((x) => x !== p));
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {list.map((p) => (
          <div key={p} className="relative">
            <img src={publicUrl(p)} alt="" className="h-20 w-20 object-cover rounded-lg border border-line" />
            <button type="button" onClick={() => remove(p)} aria-label="Hapus gambar"
              className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-danger text-white flex items-center justify-center"><X size={13} /></button>
          </div>
        ))}
        {list.length < (single ? 1 : max) && (
          <button type="button" onClick={() => ref.current?.click()} disabled={busy}
            className="h-20 w-20 rounded-lg border-2 border-dashed border-[#D5DBD7] text-muted flex flex-col items-center justify-center gap-1 text-[11px] hover:border-brand hover:text-brand">
            {busy ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />}{busy ? 'Unggah…' : 'Tambah'}
          </button>
        )}
      </div>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple={!single} hidden onChange={(e) => add(e.target.files)} />
      {err && <p className="text-danger text-[12px] mt-1">{err}</p>}
    </div>
  );
}

export function useSignedUrl(bucket, path) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!path) return setUrl('');
    supabase.storage.from(bucket).createSignedUrl(path, 300).then(({ data }) => setUrl(data?.signedUrl || ''));
  }, [bucket, path]);
  return url;
}

export function downloadCsv(name, rows) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // cegah formula injection di Excel
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const csv = [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Pill({ active, onClick, children, count }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('h-8 px-3 rounded-full text-[12.5px] border whitespace-nowrap inline-flex items-center gap-1.5',
        active ? 'bg-ink text-white border-ink' : 'bg-white border-line text-[#334155] hover:border-[#CBD5E1]')}>
      {children}{count > 0 && <span className={cx('rounded-full px-1.5 text-[11px]', active ? 'bg-white/20' : 'bg-brand text-white')}>{count}</span>}
    </button>
  );
}
