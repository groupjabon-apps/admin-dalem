import { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { rpc, useData } from '../lib/store';
import { idr, date, dateTime } from '../lib/format';
import { Card, Badge, Btn, Empty, Input, Note, Spinner, TableWrap, Toggle, useToast } from '../components/ui';
import { Pill, downloadCsv, fetchAll } from './shared';

const MINAT = { KONSUMEN: 'Konsumen', PETERNAK: 'Peternak', MITRA: 'Calon mitra', BISNIS: 'Bisnis' };

export default function Pelanggan() {
  const { canWrite } = useData();
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [minat, setMinat] = useState('');
  const load = () => fetchAll((s) => s.rpc('admin_list_customers')).then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const list = useMemo(() => (rows || []).filter((c) => (!minat || c.interest === minat) &&
    (!q || [c.full_name, c.email, c.phone].join(' ').toLowerCase().includes(q.toLowerCase()))), [rows, q, minat]);
  const setB2b = async (c, v) => {
    try { await rpc('admin_set_b2b', { p_user: c.id, p_value: v }); setRows((r) => r.map((x) => (x.id === c.id ? { ...x, is_b2b: v } : x))); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <Card pad={false} title="Pelanggan aplikasi" subtitle="Data pribadi pelanggan hanya untuk keperluan layanan. Jangan dibagikan ke luar perusahaan."
      actions={<>
        <div className="relative"><Search size={15} className="absolute left-2.5 top-2.5 text-muted" /><Input className="pl-8 w-56" placeholder="Nama / email / HP" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Btn variant="secondary" icon={Download} disabled={!list.length} onClick={() => downloadCsv('pelanggan.csv', list.map((c) => ({ nama: c.full_name, email: c.email, hp: c.phone, minat: MINAT[c.interest], b2b: c.is_b2b ? 'ya' : '', daftar: c.created_at, pesanan: c.orders_count, belanja: c.total_spent })))}>CSV</Btn>
      </>}>
      <div className="flex flex-wrap gap-2 px-4 pt-3">
        <Pill active={!minat} onClick={() => setMinat('')}>Semua ({rows?.length || 0})</Pill>
        {Object.entries(MINAT).map(([k, l]) => <Pill key={k} active={minat === k} onClick={() => setMinat(k)}>{l}</Pill>)}
      </div>
      {err && <div className="p-4"><Note tone="error">{err}</Note></div>}
      {!rows && !err ? <Spinner /> : !list.length ? <Empty title="Belum ada pelanggan" /> : (
        <TableWrap max="640px"><table className="tbl mt-2"><thead><tr><th>Nama</th><th>Kontak</th><th>Minat</th><th>Daftar</th><th>Login terakhir</th><th className="r">Pesanan</th><th className="r">Total belanja</th><th>B2B</th></tr></thead>
          <tbody>{list.map((c) => <tr key={c.id}><td className="font-medium">{c.full_name || '—'}</td><td>{c.email}<div className="text-[12px] text-muted">{c.phone}</div></td>
            <td><Badge>{MINAT[c.interest]}</Badge></td><td>{date(c.created_at)}</td><td>{c.last_sign_in_at ? dateTime(c.last_sign_in_at) : '—'}</td>
            <td className="r num">{c.orders_count}</td><td className="r num">{idr(c.total_spent)}</td>
            <td><Toggle checked={c.is_b2b} disabled={!canWrite} onChange={(v) => setB2b(c, v)} label="" /></td></tr>)}</tbody></table></TableWrap>
      )}
    </Card>
  );
}
