import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, Download } from 'lucide-react';
import { useData, rpc } from '../lib/store';
import { idr, kg, n, date, dateTime, today, ORIGIN_LABEL, ROLE_LABEL, MOVE_LABEL, downloadCsv } from '../lib/format';
import { Card, Tabs, Badge, Empty, TableWrap, Btn, Modal, Field, NumInput, Input, Select, Toggle, Stat, Note, useToast } from '../components/ui';

const originTone = { TRADING: 'blue', OWN_PRODUCTION: 'green', REPROCESSING: 'yellow', MIXED: 'gray' };

export default function Stok() {
  const [tab, setTab] = useState('batch');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'batch', label: 'Batch & penelusuran' }, { value: 'produk', label: 'Stok per produk' }, { value: 'mutasi', label: 'Log mutasi stok' }]} />
      {tab === 'batch' && <Batches />}
      {tab === 'produk' && <PerProduk />}
      {tab === 'mutasi' && <Mutasi />}
    </div>
  );
}

function daysLeft(d) { return d ? Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 864e5) : null; }

function Batches() {
  const { batches, canWrite } = useData();
  const [q, setQ] = useState(''); const [origin, setOrigin] = useState(''); const [role, setRole] = useState('');
  const [empty, setEmpty] = useState(false);
  const [adj, setAdj] = useState(null);
  const rows = useMemo(() => batches.filter((b) => (empty || n(b.qty_kg) > 0.0005) && (!origin || b.origin === origin) && (!role || b.role === role) &&
    (!q || `${b.batch_code} ${b.material_name} ${b.supplier}`.toLowerCase().includes(q.toLowerCase()))), [batches, q, origin, role, empty]);
  const stock = batches.filter((b) => n(b.qty_kg) > 0.0005);
  const totalKg = stock.reduce((s, b) => s + n(b.qty_kg), 0);
  const totalVal = stock.reduce((s, b) => s + n(b.qty_kg) * n(b.unit_cost), 0);
  const expSoon = stock.filter((b) => { const d = daysLeft(b.expiry_date); return d !== null && d <= 7; });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total stok" value={kg(totalKg)} sub={`${stock.length} batch aktif`} />
        <Stat label="Nilai persediaan" value={idr(totalVal)} sub="Qty sisa × HPP batch" />
        <Stat label="Rata-rata HPP/kg" value={idr(totalKg ? totalVal / totalKg : 0)} sub="Semua batch aktif" />
        <Stat label="Kedaluwarsa ≤ 7 hari" value={expSoon.length} tone={expSoon.length ? 'red' : undefined} sub="Prioritaskan untuk dijual" />
      </div>
      <Card pad={false} title="Batch persediaan" subtitle="Setiap batch menyimpan asal, pemasok, dan HPP per kg sehingga bisa ditelusuri sampai ke penjualan."
        actions={<>
          <div className="relative"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input className="inp inp-sm pl-8 w-52" placeholder="Cari batch / bahan / pemasok" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="inp inp-sm w-40" value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="">Semua asal</option>{Object.entries(ORIGIN_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="inp inp-sm w-36" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">Semua jenis</option>{Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <Toggle checked={empty} onChange={setEmpty} label="Tampilkan habis" />
          <Btn size="sm" variant="secondary" icon={Download} onClick={() => downloadCsv(`batch-${today()}.csv`, rows, [
            { label: 'Batch', key: 'batch_code' }, { label: 'Tanggal', key: 'batch_date' }, { label: 'Bahan', key: 'material_name' },
            { label: 'Jenis', value: (r) => ROLE_LABEL[r.role] }, { label: 'Asal', value: (r) => ORIGIN_LABEL[r.origin] },
            { label: 'Pemasok', key: 'supplier' }, { label: 'Qty awal (kg)', key: 'qty_initial_kg' }, { label: 'Sisa (kg)', key: 'qty_kg' },
            { label: 'HPP/kg', key: 'unit_cost' }, { label: 'Nilai sisa', value: (r) => Math.round(n(r.qty_kg) * n(r.unit_cost)) },
            { label: 'Estimasi', value: (r) => (r.is_estimate ? 'Ya' : 'Tidak') }, { label: 'Kedaluwarsa', key: 'expiry_date' }])}>CSV</Btn>
        </>}>
        {rows.length === 0 ? <Empty text="Batch dibuat otomatis dari Pembelian dan Produksi." /> : (
          <TableWrap max="640px">
            <table className="tbl">
              <thead><tr><th>Batch</th><th>Bahan</th><th>Asal</th><th className="r">Awal</th><th className="r">Sisa</th><th className="r">HPP/kg</th><th className="r">Nilai sisa</th><th>Kedaluwarsa</th><th>Status HPP</th>{canWrite && <th />}</tr></thead>
              <tbody>{rows.map((b) => {
                const d = daysLeft(b.expiry_date);
                return (
                  <tr key={b.id}>
                    <td><div className="font-medium whitespace-nowrap">{b.batch_code}</div><div className="text-[12px] text-muted">{date(b.batch_date)}</div></td>
                    <td>{b.material_name}<div className="text-[12px] text-muted">{ROLE_LABEL[b.role]}{b.supplier ? ` · ${b.supplier}` : ''}</div></td>
                    <td><Badge tone={originTone[b.origin]}>{ORIGIN_LABEL[b.origin]}</Badge></td>
                    <td className="r num">{kg(b.qty_initial_kg)}</td>
                    <td className="r num font-medium">{kg(b.qty_kg)}</td>
                    <td className="r num">{idr(b.unit_cost)}</td>
                    <td className="r num">{idr(n(b.qty_kg) * n(b.unit_cost))}</td>
                    <td>{b.expiry_date ? <span className={d !== null && d <= 7 && n(b.qty_kg) > 0 ? 'text-danger font-medium' : ''}>{date(b.expiry_date)}</span> : '—'}</td>
                    <td>{b.is_estimate ? <Badge tone="yellow">Yield estimasi</Badge> : <Badge tone="green">Aktual</Badge>}</td>
                    {canWrite && <td className="r"><Btn size="sm" variant="ghost" icon={SlidersHorizontal} onClick={() => setAdj(b)}>Sesuaikan</Btn></td>}
                  </tr>);
              })}</tbody>
            </table>
          </TableWrap>
        )}
      </Card>
      <AdjustModal batch={adj} onClose={() => setAdj(null)} />
    </div>
  );
}

function AdjustModal({ batch, onClose }) {
  const { reload } = useData(); const toast = useToast();
  const [type, setType] = useState('WASTE'); const [qty, setQty] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  if (!batch) return null;
  const delta = type === 'WASTE' ? -Math.abs(n(qty)) : n(qty);
  const save = async () => {
    setBusy(true);
    try {
      await rpc('adjust_stock', { p_batch_id: batch.id, p_delta_kg: delta, p_type: type, p_note: note });
      toast('Penyesuaian stok tersimpan'); setQty(''); setNote(''); onClose(); reload(['batches', 'movements']);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Sesuaikan stok · ${batch.batch_code}`}
      footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={!n(qty) || note.trim().length < 3}>Simpan</Btn></>}>
      <div className="space-y-3">
        <p className="text-[13px] text-muted">{batch.material_name} · sisa saat ini <b className="text-ink">{kg(batch.qty_kg)}</b></p>
        <Field label="Jenis"><Select value={type} onChange={(e) => setType(e.target.value)} options={[
          { value: 'WASTE', label: 'Susut / rusak (mengurangi stok)' }, { value: 'ADJUST', label: 'Koreksi stok opname (+ / −)' }]} /></Field>
        <Field label={type === 'WASTE' ? 'Jumlah susut (kg)' : 'Selisih (kg), negatif untuk mengurangi'}><NumInput value={qty} onChange={setQty} /></Field>
        <Field label="Keterangan (wajib)"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="mis. hasil stok opname 12 Des, freezer bocor" /></Field>
        {qty !== '' && <Note tone={n(batch.qty_kg) + delta < 0 ? 'error' : 'info'}>Sisa setelah penyesuaian: {kg(n(batch.qty_kg) + delta)}</Note>}
      </div>
    </Modal>
  );
}

function PerProduk() {
  const { products, stockBatches } = useData();
  const rows = useMemo(() => {
    const m = new Map();
    stockBatches.forEach((b) => {
      const key = b.product_id || `raw:${b.role}:${b.material_name}`;
      const p = products.find((x) => x.id === b.product_id);
      const r = m.get(key) || { key, sku: p?.sku || '—', name: p?.name || b.material_name, qty: 0, val: 0, cnt: 0, price: p?.selling_price };
      r.qty += n(b.qty_kg); r.val += n(b.qty_kg) * n(b.unit_cost); r.cnt += 1; m.set(key, r);
    });
    return [...m.values()].sort((a, b) => b.val - a.val);
  }, [products, stockBatches]);
  return (
    <Card pad={false} title="Stok per produk" subtitle="HPP rata-rata tertimbang dari batch yang masih tersedia.">
      {rows.length === 0 ? <Empty /> : (
        <TableWrap max="640px"><table className="tbl">
          <thead><tr><th>SKU</th><th>Produk / bahan</th><th className="r">Batch</th><th className="r">Stok</th><th className="r">HPP rata-rata/kg</th><th className="r">Nilai</th><th className="r">Harga jual</th><th className="r">Margin est.</th></tr></thead>
          <tbody>{rows.map((r) => {
            const avg = r.qty ? r.val / r.qty : 0; const mg = n(r.price) ? ((n(r.price) - avg) / n(r.price)) * 100 : null;
            return (<tr key={r.key}><td className="font-medium">{r.sku}</td><td>{r.name}</td><td className="r num">{r.cnt}</td><td className="r num">{kg(r.qty)}</td>
              <td className="r num">{idr(avg)}</td><td className="r num">{idr(r.val)}</td><td className="r num">{r.price ? idr(r.price) : '—'}</td>
              <td className={`r num ${mg !== null && mg < 0 ? 'text-danger' : ''}`}>{mg === null ? '—' : `${mg.toFixed(1)}%`}</td></tr>);
          })}</tbody>
        </table></TableWrap>
      )}
      <p className="text-[12px] text-muted px-5 py-3">Bahan tanpa SKU (mis. kelinci hidup, by-product) ditampilkan per nama bahan. Hubungkan ke SKU lewat Master Data agar masuk laporan per produk.</p>
    </Card>
  );
}

function Mutasi() {
  const { movements, batches } = useData();
  const [type, setType] = useState('');
  const bmap = useMemo(() => Object.fromEntries(batches.map((b) => [b.id, b])), [batches]);
  const rows = movements.filter((m) => !type || m.type === type);
  return (
    <Card pad={false} title="Log mutasi stok" subtitle="Semua keluar-masuk stok tercatat otomatis dan tidak bisa diubah manual (3.000 terakhir)."
      actions={<>
        <select className="inp inp-sm w-48" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Semua jenis mutasi</option>{Object.entries(MOVE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <Btn size="sm" variant="secondary" icon={Download} onClick={() => downloadCsv(`mutasi-${today()}.csv`, rows, [
          { label: 'Waktu', key: 'created_at' }, { label: 'Tanggal', key: 'move_date' }, { label: 'Batch', value: (r) => bmap[r.batch_id]?.batch_code },
          { label: 'Bahan', value: (r) => bmap[r.batch_id]?.material_name }, { label: 'Jenis', value: (r) => MOVE_LABEL[r.type] },
          { label: 'Delta (kg)', key: 'delta_kg' }, { label: 'HPP/kg', key: 'unit_cost' }, { label: 'Keterangan', key: 'note' }])}>CSV</Btn>
      </>}>
      {rows.length === 0 ? <Empty /> : (
        <TableWrap max="640px"><table className="tbl">
          <thead><tr><th>Waktu</th><th>Batch</th><th>Jenis</th><th className="r">Perubahan</th><th className="r">HPP/kg</th><th>Keterangan</th></tr></thead>
          <tbody>{rows.map((m) => (
            <tr key={m.id}><td className="whitespace-nowrap">{dateTime(m.created_at)}</td>
              <td><div className="font-medium">{bmap[m.batch_id]?.batch_code}</div><div className="text-[12px] text-muted">{bmap[m.batch_id]?.material_name}</div></td>
              <td>{MOVE_LABEL[m.type]}</td>
              <td className={`r num font-medium ${n(m.delta_kg) < 0 ? 'text-danger' : 'text-brand'}`}>{n(m.delta_kg) > 0 ? '+' : ''}{kg(m.delta_kg)}</td>
              <td className="r num">{idr(m.unit_cost)}</td><td className="text-[12.5px]">{m.note}</td></tr>))}</tbody>
        </table></TableWrap>
      )}
    </Card>
  );
}
