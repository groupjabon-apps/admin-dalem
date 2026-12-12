import { useState } from 'react';
import { Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData } from '../lib/store';
import { idr, n } from '../lib/format';
import { Btn, Empty, TableWrap, useToast, Badge, cx } from './ui';

/**
 * Tabel master data dengan tambah/ubah/hapus inline.
 * columns: [{ key, label, type: text|number|money|pct|select|bool, options, required, upper, width, render, align }]
 */
export default function CrudTable({ table, reloadKey, rows, columns, defaults = {}, validate, transform, emptyText,
  addLabel = 'Tambah', allowDelete = true, footer }) {
  const { isAdmin, reload } = useData();
  const toast = useToast();
  const [editId, setEditId] = useState(null);
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);

  const start = (row) => {
    setEditId(row ? row.id : 'new');
    const d = {};
    columns.forEach((c) => { if (!c.readOnly) d[c.key] = row ? row[c.key] ?? '' : defaults[c.key] ?? (c.type === 'bool' ? false : ''); });
    setDraft(d);
  };
  const cancel = () => { setEditId(null); setDraft({}); };

  const save = async () => {
    const payload = {};
    for (const c of columns) {
      if (c.readOnly) continue;
      let v = draft[c.key];
      if (c.type === 'number' || c.type === 'money' || c.type === 'pct') {
        if (v === '' || v == null) { if (c.required) return toast(`${c.label} wajib diisi`, 'error'); v = c.nullable ? null : 0; }
        else { v = Number(v); if (!Number.isFinite(v)) return toast(`${c.label} harus angka`, 'error'); }
      } else if (c.type === 'bool') v = !!v;
      else if (c.type === 'select') { v = v === '' ? null : v; if (c.required && v == null) return toast(`${c.label} wajib dipilih`, 'error'); }
      else {
        v = String(v ?? '').trim(); if (c.upper) v = v.toUpperCase();
        if (c.required && !v) return toast(`${c.label} wajib diisi`, 'error');
      }
      payload[c.key] = v;
    }
    const err = validate?.(payload);
    if (err) return toast(err, 'error');
    const body = transform ? transform(payload) : payload;
    setBusy(true);
    const q = editId === 'new' ? supabase.from(table).insert(body) : supabase.from(table).update(body).eq('id', editId);
    const { error } = await q;
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast(editId === 'new' ? 'Data ditambahkan' : 'Perubahan disimpan');
    cancel();
    reload([reloadKey]);
  };

  const remove = async (row) => {
    if (!window.confirm('Hapus data ini? Tindakan ini tercatat di audit log.')) return;
    const { error } = await supabase.from(table).delete().eq('id', row.id);
    if (error) return toast(errMsg(error), 'error');
    toast('Data dihapus'); reload([reloadKey]);
  };

  const editor = (c) => {
    const v = draft[c.key];
    const set = (x) => setDraft((d) => ({ ...d, [c.key]: x }));
    if (c.type === 'bool') return <input type="checkbox" className="h-4 w-4 accent-[#0B7A47]" checked={!!v} onChange={(e) => set(e.target.checked)} />;
    if (c.type === 'select') return (
      <select className="inp inp-sm" value={v ?? ''} onChange={(e) => set(e.target.value)}>
        {!c.required && <option value="">—</option>}
        {c.required && (v === '' || v == null) && <option value="">Pilih…</option>}
        {(typeof c.options === 'function' ? c.options() : c.options).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
    const isNum = ['number', 'money', 'pct'].includes(c.type);
    return <input className={cx('inp inp-sm', isNum && 'num text-right')} type={isNum ? 'number' : 'text'} step="any"
      value={v ?? ''} onChange={(e) => set(e.target.value)} placeholder={c.placeholder} maxLength={c.maxLength || 160} />;
  };

  const show = (c, row) => {
    if (c.render) return c.render(row);
    const v = row[c.key];
    if (c.type === 'money') return idr(v);
    if (c.type === 'pct') return `${n(v).toLocaleString('id-ID')}%`;
    if (c.type === 'number') return n(v).toLocaleString('id-ID');
    if (c.type === 'bool') return v ? <Badge tone="green">Ya</Badge> : <Badge>Tidak</Badge>;
    if (c.type === 'select') {
      const o = (typeof c.options === 'function' ? c.options() : c.options).find((x) => String(x.value) === String(v));
      return o?.label ?? (v ? v : '—');
    }
    return v || '—';
  };

  const align = (c) => (['number', 'money', 'pct'].includes(c.type) || c.align === 'right' ? 'r num' : '');

  const editRow = (key) => (
    <tr key={key} className="bg-mint/40">
      {columns.map((c) => <td key={c.key} className={align(c)}>{c.readOnly ? (key === 'new' ? '' : show(c, rows.find((r) => r.id === editId))) : editor(c)}</td>)}
      <td className="r">
        <div className="flex justify-end gap-1">
          <Btn size="icon" icon={Check} loading={busy} onClick={save} aria-label="Simpan" />
          <Btn size="icon" variant="secondary" icon={X} onClick={cancel} aria-label="Batal" />
        </div>
      </td>
    </tr>
  );

  return (
    <div>
      {isAdmin && (
        <div className="flex justify-end px-5 pt-4 no-print">
          <Btn size="sm" icon={Plus} onClick={() => start(null)} disabled={editId !== null}>{addLabel}</Btn>
        </div>
      )}
      {rows.length === 0 && editId !== 'new' ? (
        <Empty text={emptyText || (isAdmin ? 'Klik "Tambah" untuk mengisi data pertama.' : 'Admin belum mengisi data ini.')} />
      ) : (
        <TableWrap>
          <table className="tbl mt-2">
            <thead><tr>
              {columns.map((c) => <th key={c.key} className={align(c)} style={{ width: c.width }}>{c.label}</th>)}
              <th className="r" style={{ width: 90 }}>{isAdmin ? 'Aksi' : ''}</th>
            </tr></thead>
            <tbody>
              {editId === 'new' && editRow('new')}
              {rows.map((row) => (editId === row.id ? editRow(row.id) : (
                <tr key={row.id}>
                  {columns.map((c) => <td key={c.key} className={align(c)}>{show(c, row)}</td>)}
                  <td className="r">
                    {isAdmin && (
                      <div className="flex justify-end gap-1">
                        <Btn size="icon" variant="ghost" icon={Pencil} onClick={() => start(row)} disabled={editId !== null} aria-label="Ubah" />
                        {allowDelete && <Btn size="icon" variant="ghost" icon={Trash2} onClick={() => remove(row)} disabled={editId !== null} aria-label="Hapus" />}
                      </div>
                    )}
                  </td>
                </tr>
              )))}
            </tbody>
            {footer}
          </table>
        </TableWrap>
      )}
    </div>
  );
}
