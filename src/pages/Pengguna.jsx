import { useEffect, useState } from 'react';
import { UserPlus, Pencil } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData, rpc } from '../lib/store';
import { dateTime } from '../lib/format';
import { Card, Field, Input, Select, Btn, Note, Badge, Empty, TableWrap, Toggle, Tabs, Spinner, useToast } from '../components/ui';

const ROLES = [{ value: 'admin', label: 'Admin, semua akses termasuk master data & pengguna' },
  { value: 'operator', label: 'Operator, catat pembelian, produksi, penjualan' }, { value: 'viewer', label: 'Viewer, hanya melihat' }];
const RN = { admin: 'Admin', operator: 'Operator', viewer: 'Viewer' };

export default function Pengguna() {
  const { isAdmin } = useData();
  const [tab, setTab] = useState('staf');
  if (!isAdmin) return <Note tone="warn">Halaman ini khusus admin.</Note>;
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'staf', label: 'Staf & peran' }, { value: 'audit', label: 'Audit log' }]} />
      {tab === 'staf' ? <Staf /> : <Audit />}
    </div>
  );
}

function Staf() {
  const { staff: me } = useData();
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const blank = { email: '', name: '', role: 'operator', active: true };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const load = async () => { const { data, error } = await supabase.from('staff').select('*').order('created_at'); if (error) toast(errMsg(error), 'error'); setRows(data || []); };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await rpc('admin_upsert_staff', { p_email: f.email, p_full_name: f.name, p_role: f.role, p_active: f.active }); toast('Akses staf disimpan'); setF(blank); load(); }
    catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="grid xl:grid-cols-[380px_1fr] gap-4 items-start">
      <Card title="Tambah / ubah akses staf">
        <Note className="mb-4">Langkah 1: buat akun login di <b>Supabase Dashboard → Authentication → Users → Add user</b> (centang Auto Confirm). Langkah 2: daftarkan emailnya di sini dan pilih peran.</Note>
        <form onSubmit={save} className="space-y-3">
          <Field label="Email akun"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Nama lengkap"><Input maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Peran"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={ROLES} /></Field>
          <Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Akun aktif (nonaktifkan untuk mencabut akses)" />
          <Btn type="submit" icon={UserPlus} loading={busy} className="w-full justify-center">Simpan akses</Btn>
        </form>
      </Card>
      <Card pad={false} title="Daftar staf">
        {rows === null ? <Spinner /> : rows.length === 0 ? <Empty /> : (
          <TableWrap max="none"><table className="tbl">
            <thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Status</th><th>Sejak</th><th /></tr></thead>
            <tbody>{rows.map((s) => (
              <tr key={s.user_id}><td className="font-medium">{s.full_name || '—'}{s.user_id === me.user_id && <span className="text-muted text-[12px]"> (Anda)</span>}</td>
                <td>{s.email}</td><td><Badge tone={s.role === 'admin' ? 'green' : s.role === 'operator' ? 'blue' : 'gray'}>{RN[s.role]}</Badge></td>
                <td>{s.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}</td><td>{dateTime(s.created_at)}</td>
                <td className="r"><Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setF({ email: s.email, name: s.full_name, role: s.role, active: s.is_active })} /></td></tr>))}
            </tbody></table></TableWrap>
        )}
      </Card>
    </div>
  );
}

const TBL = { products: 'Produk', categories: 'Kategori', trading_prices: 'Harga trading', rabbit_tiers: 'Tier kelinci', direct_costs: 'Biaya proses',
  overhead_costs: 'Overhead', yield_params: 'Yield', app_settings: 'Pengaturan', batches: 'Batch', sales: 'Penjualan', production_runs: 'Produksi',
  hpp_snapshots: 'Snapshot HPP', staff: 'Staf' };
const ACT = { INSERT: ['Tambah', 'green'], UPDATE: ['Ubah', 'blue'], DELETE: ['Hapus', 'red'] };

function Audit() {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [staffMap, setStaffMap] = useState({});
  const [table, setTable] = useState('');
  useEffect(() => {
    let q = supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(300);
    if (table) q = q.eq('table_name', table);
    q.then(({ data, error }) => { if (error) toast(errMsg(error), 'error'); setRows(data || []); });
    supabase.from('staff').select('user_id, full_name, email').then(({ data }) => setStaffMap(Object.fromEntries((data || []).map((s) => [s.user_id, s.full_name || s.email]))));
  }, [table]); // eslint-disable-line

  const diff = (r) => {
    if (r.action !== 'UPDATE' || !r.old_data || !r.new_data) return null;
    return Object.keys(r.new_data).filter((k) => !['updated_at'].includes(k) && JSON.stringify(r.old_data[k]) !== JSON.stringify(r.new_data[k]))
      .map((k) => `${k}: ${fmt(r.old_data[k])} → ${fmt(r.new_data[k])}`).join(' · ');
  };
  return (
    <Card pad={false} title="Audit log" subtitle="300 perubahan terakhir. Catatan ini tidak bisa diubah atau dihapus dari aplikasi."
      actions={<select className="inp inp-sm w-44" value={table} onChange={(e) => { setRows(null); setTable(e.target.value); }}>
        <option value="">Semua tabel</option>{Object.entries(TBL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}>
      {rows === null ? <Spinner /> : rows.length === 0 ? <Empty /> : (
        <TableWrap max="700px"><table className="tbl">
          <thead><tr><th>Waktu</th><th>Oleh</th><th>Aksi</th><th>Data</th><th>Detail</th></tr></thead>
          <tbody>{rows.map((r) => {
            const d = r.new_data || r.old_data || {};
            return (
              <tr key={r.id}><td className="whitespace-nowrap">{dateTime(r.at)}</td><td>{staffMap[r.actor] || (r.actor ? 'Pengguna lain' : 'Sistem')}</td>
                <td><Badge tone={ACT[r.action]?.[1]}>{ACT[r.action]?.[0] || r.action}</Badge></td>
                <td>{TBL[r.table_name] || r.table_name}<div className="text-[12px] text-muted">{d.sku || d.code || d.batch_code || d.invoice_no || d.run_code || d.name || d.email || ''}</div></td>
                <td className="text-[12px] text-muted max-w-[420px] break-words">{diff(r) || ''}</td></tr>);
          })}</tbody></table></TableWrap>
      )}
    </Card>
  );
}
const fmt = (v) => (v === null || v === undefined ? '∅' : typeof v === 'object' ? JSON.stringify(v).slice(0, 40) : String(v).slice(0, 40));
