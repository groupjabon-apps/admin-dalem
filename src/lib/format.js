const idr0 = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const num3 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 });

export const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export const idr = (v) => idr0.format(Math.round(n(v))).replace(/ /g, ' ');
export const fmtNum = (v) => num.format(n(v));
export const kg = (v) => `${num3.format(n(v))} kg`;
export const pct = (v, d = 1) => `${n(v).toFixed(d).replace('.', ',')}%`;
export function compact(v) {
  const x = n(v), a = Math.abs(x), s = x < 0 ? '-' : '';
  if (a >= 1e9) return `${s}Rp${(a / 1e9).toFixed(2).replace('.', ',')} M`;
  if (a >= 1e6) return `${s}Rp${(a / 1e6).toFixed(1).replace('.', ',')} jt`;
  if (a >= 1e3) return `${s}Rp${Math.round(a / 1e3)} rb`;
  return idr(x);
}
const dFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
const dtFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const date = (v) => (v ? dFmt.format(new Date(String(v).length === 10 ? v + 'T00:00:00' : v)) : '-');
export const dateTime = (v) => (v ? dtFmt.format(new Date(v)) : '-');
export const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const monthStart = () => today().slice(0, 8) + '01';

export const ORIGIN_LABEL = { TRADING: 'Trading', OWN_PRODUCTION: 'Produksi sendiri', REPROCESSING: 'Reproses', MIXED: 'Campuran' };
export const ROLE_LABEL = { LIVE_RABBIT: 'Kelinci hidup', CARCASS: 'Karkas', MEAT: 'Daging', ORGAN: 'Organ', FAT: 'Lemak',
  BONE: 'Tulang', BYPRODUCT: 'By-product', PROCESSED: 'Olahan', OTHER: 'Lainnya' };
export const MOVE_LABEL = { PURCHASE_IN: 'Pembelian masuk', PROD_IN: 'Hasil produksi', PROD_OUT: 'Dipakai produksi',
  SALE_OUT: 'Terjual', SALE_VOID_IN: 'Batal jual (kembali)', ADJUST: 'Penyesuaian', WASTE: 'Susut/rusak' };
export const BASIS_LABEL = { PER_KG_OUTPUT: 'per kg output', PER_KG_INPUT: 'per kg input', PER_BATCH: 'per batch', PER_HEAD: 'per ekor' };
export const STAGE_LABEL = { LIVE_TO_CARCASS: 'Kelinci hidup → karkas & by-product', CARCASS_DEBONING: 'Deboning karkas', BONE_DISTRIBUTION: 'Distribusi tulang' };

// CSV aman: escape kutip & cegah formula injection di Excel
export function downloadCsv(filename, rows, columns) {
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map((c) => esc(c.label)).join(';');
  const body = rows.map((r) => columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(';'));
  const blob = new Blob(['﻿' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
