import { useMemo, useState } from 'react';
import { Download, Printer, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData } from '../lib/store';
import { idr, kg, n, pct, date, dateTime, today, monthStart, downloadCsv } from '../lib/format';
import { Card, Field, Input, Btn, Empty, TableWrap, Tabs, Badge, useToast } from '../components/ui';
import { summarize } from './Penjualan';

export default function Laporan() {
  const [tab, setTab] = useState('labarugi');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'labarugi', label: 'Laba rugi ringkas' }, { value: 'snapshot', label: 'Snapshot HPP' }]} />
      {tab === 'labarugi' ? <LabaRugi /> : <Snapshots />}
    </div>
  );
}

function monthsBetween(a, b) {
  const s = new Date(a + 'T00:00:00'), e = new Date(b + 'T00:00:00');
  const days = Math.round((e - s) / 864e5) + 1;
  return Math.max(days, 0) / 30.4375;
}

function LabaRugi() {
  const { sales, overheads, movements, batches, staff } = useData();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const bmap = useMemo(() => Object.fromEntries(batches.map((b) => [b.id, b])), [batches]);
  const rows = useMemo(() => summarize(sales, from, to, (s) => ({ id: s.sku_code || s.sku_name, label: s.sku_code || '—', sub: s.sku_name })), [sales, from, to]);
  const revenue = rows.reduce((a, r) => a + r.revenue, 0), cogs = rows.reduce((a, r) => a + r.cogs, 0);
  const waste = movements.filter((m) => (m.type === 'WASTE' || (m.type === 'ADJUST' && n(m.delta_kg) < 0)) && m.move_date >= from && m.move_date <= to)
    .reduce((a, m) => a + Math.abs(n(m.delta_kg)) * n(m.unit_cost), 0);
  const months = monthsBetween(from, to);
  const ovItems = overheads.filter((o) => o.is_active);
  const overhead = ovItems.reduce((a, o) => a + n(o.amount), 0) * months;
  const gp = revenue - cogs; const op = gp - waste - overhead;

  const exportCsv = () => downloadCsv(`laba-rugi-${from}_${to}.csv`, [
    ...rows.map((r) => ({ a: r.label, b: r.sub, q: r.qty, rev: Math.round(r.revenue), c: Math.round(r.cogs), g: Math.round(r.gp), m: r.margin.toFixed(2) })),
    { a: 'TOTAL', b: '', q: rows.reduce((s, r) => s + r.qty, 0), rev: Math.round(revenue), c: Math.round(cogs), g: Math.round(gp), m: revenue ? ((gp / revenue) * 100).toFixed(2) : '' },
    { a: 'Susut/penyesuaian stok', g: -Math.round(waste) }, { a: `Overhead tetap (${months.toFixed(2)} bln)`, g: -Math.round(overhead) },
    { a: 'LABA OPERASIONAL (estimasi)', g: Math.round(op) },
  ], [{ label: 'SKU / Pos', key: 'a' }, { label: 'Produk', key: 'b' }, { label: 'Qty (kg)', key: 'q' }, { label: 'Omzet', key: 'rev' },
    { label: 'HPP', key: 'c' }, { label: 'Laba', key: 'g' }, { label: 'Margin %', key: 'm' }]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 no-print">
        <Field label="Dari"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Sampai"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Btn variant="secondary" icon={Download} onClick={exportCsv}>Ekspor CSV</Btn>
        <Btn variant="secondary" icon={Printer} onClick={() => window.print()}>Cetak / PDF</Btn>
      </div>
      <Card title="Laporan laba rugi ringkas" subtitle={`Periode ${date(from)} – ${date(to)} · dicetak oleh ${staff.full_name || staff.email} pada ${dateTime(new Date())}`}>
        <div className="max-w-xl text-[14px]">
          <PL l="Omzet bersih (setelah diskon)" v={revenue} />
          <PL l="Harga pokok penjualan (HPP batch)" v={-cogs} />
          <PL l="Laba kotor" v={gp} b sub={revenue ? `Margin ${pct((gp / revenue) * 100)}` : ''} />
          <PL l="Susut & penyesuaian stok" v={-waste} />
          <PL l={`Overhead tetap (${months.toFixed(2).replace('.', ',')} bulan × ${idr(ovItems.reduce((a, o) => a + n(o.amount), 0))})`} v={-overhead} />
          <PL l="Laba operasional (estimasi)" v={op} b big />
        </div>
        <p className="text-[12px] text-muted mt-3">Overhead dihitung prorata dari master overhead bulanan. Pajak, penyusutan aset, dan biaya pemasaran belum termasuk.</p>
      </Card>
      <Card pad={false} title="Rincian per SKU">
        {rows.length === 0 ? <Empty text="Tidak ada penjualan pada periode ini." /> : (
          <TableWrap max="none"><table className="tbl">
            <thead><tr><th>SKU</th><th>Produk</th><th className="r">Qty</th><th className="r">Omzet</th><th className="r">HPP</th><th className="r">Laba kotor</th><th className="r">Margin</th><th className="r">Kontribusi</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}><td className="font-medium">{r.label}</td><td>{r.sub}</td><td className="r num">{kg(r.qty)}</td><td className="r num">{idr(r.revenue)}</td>
                <td className="r num">{idr(r.cogs)}</td><td className={`r num ${r.gp < 0 ? 'text-danger' : ''}`}>{idr(r.gp)}</td><td className="r num">{pct(r.margin)}</td>
                <td className="r num">{gp ? pct((r.gp / gp) * 100) : '—'}</td></tr>))}</tbody>
          </table></TableWrap>
        )}
      </Card>
      {waste > 0 && (
        <Card pad={false} title="Rincian susut & penyesuaian">
          <TableWrap max="320px"><table className="tbl"><thead><tr><th>Tanggal</th><th>Batch</th><th className="r">Kg</th><th className="r">Nilai</th><th>Keterangan</th></tr></thead>
            <tbody>{movements.filter((m) => (m.type === 'WASTE' || (m.type === 'ADJUST' && n(m.delta_kg) < 0)) && m.move_date >= from && m.move_date <= to).map((m) => (
              <tr key={m.id}><td>{date(m.move_date)}</td><td>{bmap[m.batch_id]?.batch_code}</td><td className="r num">{kg(m.delta_kg)}</td>
                <td className="r num">{idr(Math.abs(n(m.delta_kg)) * n(m.unit_cost))}</td><td>{m.note}</td></tr>))}</tbody></table></TableWrap>
        </Card>
      )}
    </div>
  );
}

function PL({ l, v, b, big, sub }) {
  return (
    <div className={`flex justify-between gap-4 py-2 ${b ? 'border-t border-line font-bold' : ''} ${big ? 'text-[16px] border-t-2 border-ink' : ''}`}>
      <span>{l}{sub && <span className="text-muted font-normal text-[12.5px] ml-2">{sub}</span>}</span>
      <span className={`num ${v < 0 && b ? 'text-danger' : ''}`}>{v < 0 ? `(${idr(-v)})` : idr(v)}</span>
    </div>
  );
}

function Snapshots() {
  const { snapshots, isAdmin, reload } = useData();
  const toast = useToast();
  const [open, setOpen] = useState({});
  const del = async (s) => {
    if (!window.confirm('Hapus snapshot ini?')) return;
    const { error } = await supabase.from('hpp_snapshots').delete().eq('id', s.id);
    if (error) return toast(errMsg(error), 'error');
    toast('Snapshot dihapus'); reload(['snapshots']);
  };
  return (
    <Card pad={false} title="Snapshot HPP" subtitle="Rekaman perhitungan HPP pada waktu tertentu, untuk pembanding harga & audit. Disimpan dari Kalkulator HPP atau Reproses."
      actions={<Btn size="sm" variant="secondary" icon={Download} onClick={() => downloadCsv(`snapshot-hpp-${today()}.csv`, snapshots, [
        { label: 'Waktu', key: 'created_at' }, { label: 'SKU', key: 'sku_code' }, { label: 'Produk', key: 'sku_name' }, { label: 'Skenario', key: 'scenario' },
        { label: 'Qty (kg)', key: 'qty_kg' }, { label: 'Total HPP', key: 'total_hpp' }, { label: 'HPP/kg', key: 'hpp_per_kg' }, { label: 'Harga jual', key: 'selling_price' },
        { label: 'Simulasi', value: (r) => (r.is_whatif ? 'Ya' : 'Tidak') }])}>CSV</Btn>}>
      {snapshots.length === 0 ? <Empty text="Belum ada snapshot. Simpan dari Kalkulator HPP." /> : (
        <TableWrap max="700px"><table className="tbl">
          <thead><tr><th /><th>Waktu</th><th>SKU</th><th>Skenario</th><th className="r">Qty</th><th className="r">HPP/kg</th><th className="r">Harga jual</th><th className="r">Margin</th><th /></tr></thead>
          <tbody>{snapshots.map((s) => {
            const m = n(s.selling_price) ? ((n(s.selling_price) - n(s.hpp_per_kg)) / n(s.selling_price)) * 100 : null;
            return [
              <tr key={s.id} className="cursor-pointer" onClick={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))}>
                <td className="w-8">{open[s.id] ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                <td className="whitespace-nowrap">{dateTime(s.created_at)}</td><td><b>{s.sku_code}</b> <span className="text-muted text-[12px]">{s.sku_name}</span></td>
                <td>{s.scenario} {s.is_whatif && <Badge tone="yellow">Simulasi</Badge>}</td>
                <td className="r num">{kg(s.qty_kg)}</td><td className="r num font-medium">{idr(s.hpp_per_kg)}</td><td className="r num">{idr(s.selling_price)}</td>
                <td className="r num">{m === null ? '—' : pct(m)}</td>
                <td className="r" onClick={(e) => e.stopPropagation()}>{isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => del(s)} />}</td>
              </tr>,
              open[s.id] && (<tr key={s.id + 'd'}><td /><td colSpan={8} className="bg-canvas">
                <ul className="text-[12.5px] space-y-1 py-1">{(s.breakdown || []).map((x, i) => (
                  <li key={i} className="flex justify-between gap-3"><span><b>{x.label}</b> <span className="text-muted">{x.batch !== '-' ? x.batch + ' · ' : ''}{x.note}</span></span><span className="num">{idr(x.cost)}</span></li>))}</ul>
              </td></tr>),
            ];
          })}</tbody>
        </table></TableWrap>
      )}
    </Card>
  );
}
