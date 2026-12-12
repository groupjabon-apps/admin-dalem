import { useMemo, useState } from 'react';
import { Receipt, Ban, Download } from 'lucide-react';
import { useData, rpc } from '../lib/store';
import { idr, kg, n, pct, date, today, monthStart, ORIGIN_LABEL, downloadCsv } from '../lib/format';
import { Card, Field, Input, NumInput, Select, Btn, Note, Badge, Empty, TableWrap, Stat, Tabs, Modal, useToast } from '../components/ui';

export default function Penjualan() {
  const [tab, setTab] = useState('catat');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'catat', label: 'Catat & daftar penjualan' }, { value: 'profit', label: 'Profitabilitas per SKU' }, { value: 'pelanggan', label: 'Per pelanggan' }]} />
      {tab !== 'catat' && (
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <Field label="Dari"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Sampai"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      )}
      {tab === 'catat' && <Catat />}
      {tab === 'profit' && <Profit from={from} to={to} groupBy="sku" />}
      {tab === 'pelanggan' && <Profit from={from} to={to} groupBy="customer" />}
    </div>
  );
}

function Catat() {
  const { stockBatches, productById, sales, canWrite, isAdmin, reload } = useData();
  const toast = useToast();
  const blank = { batch: '', customer: '', qty: '', price: '', disc: '', date: today(), note: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [voidRow, setVoidRow] = useState(null);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));
  const sellable = stockBatches.filter((b) => b.role !== 'LIVE_RABBIT');
  const b = sellable.find((x) => x.id === f.batch);
  const prod = b ? productById[b.product_id] : null;
  const price = f.price !== '' ? n(f.price) : n(prod?.selling_price);
  const revenue = n(f.qty) * price - n(f.disc);
  const cogs = n(f.qty) * n(b?.unit_cost);
  const [q, setQ] = useState('');
  const list = useMemo(() => sales.filter((s) => !q || `${s.invoice_no} ${s.customer} ${s.sku_code} ${s.sku_name}`.toLowerCase().includes(q.toLowerCase())), [sales, q]);

  const submit = async (e) => {
    e.preventDefault();
    if (!b) return toast('Pilih batch yang dijual', 'error');
    if (f.price === '' && !n(prod?.selling_price)) return toast('Isi harga jual per kg', 'error');
    if (!(n(f.qty) > 0)) return toast('Isi jumlah (kg)', 'error');
    setBusy(true);
    try {
      const s = await rpc('record_sale', { p_batch_id: b.id, p_customer: f.customer, p_qty_kg: n(f.qty), p_price_per_kg: price,
        p_discount: n(f.disc), p_sale_date: f.date, p_note: f.note });
      toast(`Penjualan ${s.invoice_no} tersimpan`);
      setF({ ...blank, date: f.date }); reload(['sales', 'batches', 'movements']);
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="grid xl:grid-cols-[400px_1fr] gap-4 items-start">
      <Card title="Catat penjualan" subtitle="HPP diambil dari batch yang dijual sehingga laba per transaksi akurat (bukan perkiraan).">
        {!canWrite ? <Note>Peran Anda hanya bisa melihat.</Note> : (
          <form onSubmit={submit} className="space-y-3">
            <Field label="Batch yang dijual">
              <Select value={f.batch} onChange={set('batch')} placeholder={sellable.length ? 'Pilih batch' : 'Belum ada stok'}
                options={sellable.map((x) => ({ value: x.id, label: `${x.batch_code} · ${productById[x.product_id]?.sku || x.material_name} · sisa ${kg(x.qty_kg)}` }))} /></Field>
            {b && <div className="text-[12.5px] text-muted -mt-1">{b.material_name} · {ORIGIN_LABEL[b.origin]} · HPP {idr(b.unit_cost)}/kg{!b.product_id && ' · batch belum terhubung ke SKU'}</div>}
            <Field label="Pelanggan"><Input required maxLength={160} value={f.customer} onChange={set('customer')} placeholder="Nama toko / resto / pelanggan" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Jumlah (kg)" hint={b ? `Maks ${kg(b.qty_kg)}` : undefined}><NumInput required min="0" value={f.qty} onChange={set('qty')} /></Field>
              <Field label="Harga / kg" hint={prod ? `Standar ${idr(prod.selling_price)}` : undefined}><NumInput min="0" value={f.price} onChange={set('price')} /></Field>
              <Field label="Diskon (Rp)"><NumInput min="0" value={f.disc} onChange={set('disc')} /></Field>
              <Field label="Tanggal"><Input type="date" value={f.date} onChange={set('date')} required /></Field>
            </div>
            <Field label="Catatan"><Input maxLength={300} value={f.note} onChange={set('note')} placeholder="No. PO, metode bayar, dll." /></Field>
            <div className="rounded-lg bg-canvas border border-line p-3 text-[13px] space-y-1">
              <div className="flex justify-between"><span className="text-muted">Omzet</span><span className="num">{idr(revenue)}</span></div>
              <div className="flex justify-between"><span className="text-muted">HPP</span><span className="num">{idr(cogs)}</span></div>
              <div className="flex justify-between font-bold pt-1 border-t border-line"><span>Laba kotor</span>
                <span className={`num ${revenue - cogs < 0 ? 'text-danger' : 'text-brand'}`}>{idr(revenue - cogs)} {revenue > 0 && `(${pct(((revenue - cogs) / revenue) * 100)})`}</span></div>
            </div>
            <Btn type="submit" icon={Receipt} loading={busy} className="w-full justify-center">Simpan penjualan</Btn>
          </form>
        )}
      </Card>

      <Card pad={false} title="Daftar penjualan" subtitle="Nomor faktur otomatis berurutan per bulan (INV-YYYYMM-0001)."
        actions={<><input className="inp inp-sm w-56" placeholder="Cari faktur / pelanggan / SKU" value={q} onChange={(e) => setQ(e.target.value)} />
          <Btn size="sm" variant="secondary" icon={Download} onClick={() => downloadCsv(`penjualan-${today()}.csv`, list, [
            { label: 'Faktur', key: 'invoice_no' }, { label: 'Tanggal', key: 'sale_date' }, { label: 'Pelanggan', key: 'customer' }, { label: 'SKU', key: 'sku_code' },
            { label: 'Produk', key: 'sku_name' }, { label: 'Batch', key: 'batch_code' }, { label: 'Qty (kg)', key: 'qty_kg' }, { label: 'Harga/kg', key: 'price_per_kg' },
            { label: 'Diskon', key: 'discount' }, { label: 'Omzet', key: 'revenue' }, { label: 'HPP', key: 'cogs' },
            { label: 'Laba kotor', value: (r) => n(r.revenue) - n(r.cogs) }, { label: 'Status', key: 'status' }])}>CSV</Btn></>}>
        {list.length === 0 ? <Empty text="Penjualan yang dicatat akan muncul di sini." /> : (
          <TableWrap max="700px"><table className="tbl">
            <thead><tr><th>Faktur</th><th>Pelanggan</th><th>Produk / batch</th><th className="r">Qty</th><th className="r">Omzet</th><th className="r">HPP</th><th className="r">Laba kotor</th><th /></tr></thead>
            <tbody>{list.map((s) => {
              const gp = n(s.revenue) - n(s.cogs); const v = s.status === 'VOID';
              return (
                <tr key={s.id} className={v ? 'opacity-55' : ''}>
                  <td><div className="font-medium whitespace-nowrap">{s.invoice_no}</div><div className="text-[12px] text-muted">{date(s.sale_date)}</div></td>
                  <td>{s.customer}</td>
                  <td>{s.sku_code || s.sku_name}<div className="text-[12px] text-muted">{s.batch_code}</div></td>
                  <td className="r num">{kg(s.qty_kg)}</td>
                  <td className="r num">{idr(s.revenue)}</td><td className="r num">{idr(s.cogs)}</td>
                  <td className={`r num font-medium ${gp < 0 ? 'text-danger' : ''}`}>{v ? <Badge tone="red">Batal</Badge> : idr(gp)}</td>
                  <td className="r">{isAdmin && !v && <Btn size="icon" variant="ghost" icon={Ban} aria-label="Batalkan" title="Batalkan penjualan" onClick={() => setVoidRow(s)} />}</td>
                </tr>);
            })}</tbody>
          </table></TableWrap>
        )}
      </Card>
      <VoidModal row={voidRow} onClose={() => setVoidRow(null)} />
    </div>
  );
}

function VoidModal({ row, onClose }) {
  const { reload } = useData(); const toast = useToast();
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  if (!row) return null;
  const go = async () => {
    setBusy(true);
    try { await rpc('void_sale', { p_sale_id: row.id, p_reason: reason }); toast(`${row.invoice_no} dibatalkan, stok dikembalikan`); setReason(''); onClose(); reload(['sales', 'batches', 'movements']); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Batalkan ${row.invoice_no}?`}
      footer={<><Btn variant="secondary" onClick={onClose}>Kembali</Btn><Btn variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={go}>Batalkan penjualan</Btn></>}>
      <p className="text-[13px] text-muted mb-3">{kg(row.qty_kg)} akan dikembalikan ke batch {row.batch_code}. Faktur tetap tersimpan dengan status Batal.</p>
      <Field label="Alasan (wajib)"><Input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

export function summarize(sales, from, to, key) {
  const m = new Map();
  sales.filter((s) => s.status === 'POSTED' && s.sale_date >= from && s.sale_date <= to).forEach((s) => {
    const k = key(s);
    const r = m.get(k.id) || { ...k, qty: 0, revenue: 0, cogs: 0, trx: 0 };
    r.qty += n(s.qty_kg); r.revenue += n(s.revenue); r.cogs += n(s.cogs); r.trx += 1; m.set(k.id, r);
  });
  return [...m.values()].map((r) => ({ ...r, gp: r.revenue - r.cogs, margin: r.revenue ? ((r.revenue - r.cogs) / r.revenue) * 100 : 0 })).sort((a, b) => b.revenue - a.revenue);
}

function Profit({ from, to, groupBy }) {
  const { sales } = useData();
  const rows = useMemo(() => summarize(sales, from, to, groupBy === 'sku'
    ? (s) => ({ id: s.sku_code || s.sku_name, label: s.sku_code || '—', sub: s.sku_name })
    : (s) => ({ id: s.customer.toLowerCase(), label: s.customer, sub: '' })), [sales, from, to, groupBy]);
  const t = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, cogs: a.cogs + r.cogs, qty: a.qty + r.qty }), { revenue: 0, cogs: 0, qty: 0 });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Omzet" value={idr(t.revenue)} sub={`${kg(t.qty)} terjual`} />
        <Stat label="HPP (COGS)" value={idr(t.cogs)} />
        <Stat label="Laba kotor" value={idr(t.revenue - t.cogs)} tone={t.revenue - t.cogs < 0 ? 'red' : 'green'} />
        <Stat label="Margin kotor" value={t.revenue ? pct(((t.revenue - t.cogs) / t.revenue) * 100) : '—'} />
      </div>
      <Card pad={false} title={groupBy === 'sku' ? 'Profitabilitas per SKU' : 'Penjualan per pelanggan'} subtitle={`${date(from)} – ${date(to)} · penjualan berstatus batal tidak dihitung`}>
        {rows.length === 0 ? <Empty text="Tidak ada penjualan pada periode ini." /> : (
          <TableWrap max="none"><table className="tbl">
            <thead><tr><th>{groupBy === 'sku' ? 'SKU' : 'Pelanggan'}</th><th className="r">Transaksi</th><th className="r">Qty</th><th className="r">Omzet</th><th className="r">HPP</th><th className="r">Laba kotor</th><th className="r">Margin</th><th style={{ width: 160 }} /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}><td><div className="font-medium">{r.label}</div>{r.sub && <div className="text-[12px] text-muted">{r.sub}</div>}</td>
                <td className="r num">{r.trx}</td><td className="r num">{kg(r.qty)}</td><td className="r num">{idr(r.revenue)}</td><td className="r num">{idr(r.cogs)}</td>
                <td className={`r num font-medium ${r.gp < 0 ? 'text-danger' : ''}`}>{idr(r.gp)}</td><td className={`r num ${r.margin < 0 ? 'text-danger' : ''}`}>{pct(r.margin)}</td>
                <td><div className="h-2 rounded-full bg-canvas overflow-hidden"><div className="h-full bg-brand" style={{ width: `${Math.max(0, Math.min(100, r.margin))}%` }} /></div></td></tr>))}
            </tbody>
          </table></TableWrap>
        )}
      </Card>
    </div>
  );
}
