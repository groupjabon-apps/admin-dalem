import { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend } from 'recharts';
import { Calculator, Boxes, Factory, TrendingUp, ShoppingCart, Database, CheckCircle2, Circle, AlertTriangle, Wallet, Package, Scale } from 'lucide-react';
import { useData } from '../lib/store';
import { idr, compact, kg, n, pct, date, today, monthStart, ORIGIN_LABEL } from '../lib/format';
import { Card, Stat, Empty, Badge, TableWrap, cx } from '../components/ui';

// Palet kategori tervalidasi (CVD aman) — urutan tetap
const C = { TRADING: '#2272B5', OWN_PRODUCTION: '#0B7A47', REPROCESSING: '#C98A12', MIXED: '#B5487E' };
const ORDER = ['OWN_PRODUCTION', 'TRADING', 'REPROCESSING', 'MIXED'];

export default function Dashboard({ go }) {
  const d = useData();
  const { sales, stockBatches, products, tradingPrices, rabbitTiers, directCosts, yields, totalOverhead } = d;
  const ms = monthStart(), td = today();

  const month = useMemo(() => {
    const s = sales.filter((x) => x.status === 'POSTED' && x.sale_date >= ms && x.sale_date <= td);
    const revenue = s.reduce((a, x) => a + n(x.revenue), 0), cogs = s.reduce((a, x) => a + n(x.cogs), 0);
    return { revenue, cogs, gp: revenue - cogs, qty: s.reduce((a, x) => a + n(x.qty_kg), 0), trx: s.length };
  }, [sales, ms, td]);

  const stock = useMemo(() => {
    const by = {}; let kgT = 0, val = 0;
    stockBatches.forEach((b) => { const v = n(b.qty_kg) * n(b.unit_cost); by[b.origin] = (by[b.origin] || 0) + v; kgT += n(b.qty_kg); val += v; });
    return { kg: kgT, val, pie: ORDER.filter((o) => by[o] > 0).map((o) => ({ key: o, name: ORIGIN_LABEL[o], value: Math.round(by[o]) })) };
  }, [stockBatches]);

  const daily = useMemo(() => {
    const days = []; const base = new Date(td + 'T00:00:00');
    for (let i = 29; i >= 0; i--) { const x = new Date(base); x.setDate(x.getDate() - i); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); days.push(x.toISOString().slice(0, 10)); }
    const m = Object.fromEntries(days.map((k) => [k, { day: k, label: k.slice(8) + '/' + k.slice(5, 7), Omzet: 0, HPP: 0 }]));
    sales.forEach((s) => { if (s.status === 'POSTED' && m[s.sale_date]) { m[s.sale_date].Omzet += n(s.revenue); m[s.sale_date].HPP += n(s.cogs); } });
    return days.map((k) => m[k]);
  }, [sales, td]);
  const hasDaily = daily.some((x) => x.Omzet || x.HPP);

  const skuMargin = useMemo(() => {
    const m = {};
    stockBatches.forEach((b) => { if (!b.product_id) return; const r = (m[b.product_id] ||= { q: 0, v: 0 }); r.q += n(b.qty_kg); r.v += n(b.qty_kg) * n(b.unit_cost); });
    return products.filter((p) => m[p.id] && n(p.selling_price) > 0).map((p) => {
      const hpp = m[p.id].v / m[p.id].q; return { p, hpp, sell: n(p.selling_price), margin: ((n(p.selling_price) - hpp) / n(p.selling_price)) * 100 };
    }).sort((a, b) => a.margin - b.margin).slice(0, 8);
  }, [stockBatches, products]);

  const expiring = stockBatches.filter((b) => b.expiry_date && b.expiry_date <= addDays(td, 7)).sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  const estimates = stockBatches.filter((b) => b.is_estimate).length;

  const steps = [
    { done: products.length > 0, label: 'Isi Produk / SKU dan harga jual', to: 'master' },
    { done: tradingPrices.length > 0 || rabbitTiers.length > 0, label: 'Isi harga beli trading & tier kelinci hidup', to: 'master' },
    { done: directCosts.length > 0, label: 'Isi biaya proses & overhead bulanan', to: 'master' },
    { done: yields.length > 0, label: 'Isi parameter yield potong & deboning', to: 'master' },
    { done: d.batches.length > 0, label: 'Catat pembelian pertama', to: 'pembelian' },
    { done: sales.length > 0, label: 'Catat penjualan pertama', to: 'penjualan' },
  ];
  const setupLeft = steps.filter((s) => !s.done).length;

  return (
    <div className="space-y-4">
      {setupLeft > 0 && (
        <Card title="Mulai di sini" subtitle={`Sistem masih kosong dan siap diisi data asli. ${steps.length - setupLeft} dari ${steps.length} langkah selesai.`}>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2">
            {steps.map((s, i) => (
              <button key={i} onClick={() => go(s.to)} className={cx('flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-[13px]', s.done ? 'border-[#CBE6D5] bg-mint/50 text-brand-dark' : 'border-line hover:border-brand')}>
                {s.done ? <CheckCircle2 size={17} className="text-brand shrink-0" /> : <Circle size={17} className="text-muted shrink-0" />}
                <span className={s.done ? 'line-through opacity-70' : ''}>{i + 1}. {s.label}</span>
              </button>))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat icon={Wallet} label="Omzet bulan ini" value={compact(month.revenue)} sub={`${month.trx} transaksi · ${kg(month.qty)}`} />
        <Stat icon={TrendingUp} label="Laba kotor bulan ini" value={compact(month.gp)} tone={month.gp < 0 ? 'red' : undefined}
          sub={month.revenue ? `Margin ${pct((month.gp / month.revenue) * 100)} · overhead ${compact(totalOverhead)}/bln` : `Overhead tetap ${compact(totalOverhead)}/bln`} />
        <Stat icon={Scale} label="Nilai persediaan" value={compact(stock.val)} sub={`${kg(stock.kg)} di ${stockBatches.length} batch`} />
        <Stat icon={Package} label="SKU aktif" value={products.filter((p) => p.status === 'ACTIVE').length} sub={`${products.filter((p) => p.is_preorder && p.status === 'ACTIVE').length} pre-order`} />
      </div>

      <div className="grid xl:grid-cols-[1fr_360px] gap-4">
        <Card title="Omzet dan HPP harian, 30 hari terakhir" subtitle="Rupiah per hari dari penjualan yang tercatat (tidak termasuk yang dibatalkan).">
          {!hasDaily ? <Empty text="Grafik muncul setelah ada penjualan." /> : (
            <div className="h-[280px]">
              <ResponsiveContainer>
                <BarChart data={daily} barGap={2} margin={{ left: 4, right: 8, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="#EEF1EF" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5F6B65' }} tickLine={false} axisLine={{ stroke: '#E3E7E4' }} interval="preserveStartEnd" minTickGap={18} />
                  <YAxis tickFormatter={(v) => compact(v).replace('Rp', '')} tick={{ fontSize: 11, fill: '#5F6B65' }} tickLine={false} axisLine={false} width={56} />
                  <Tooltip cursor={{ fill: '#F2F5F3' }} formatter={(v) => idr(v)} labelFormatter={(_l, p) => p?.[0] ? date(p[0].payload.day) : ''}
                    contentStyle={{ borderRadius: 10, border: '1px solid #E3E7E4', fontSize: 12.5 }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12.5, color: '#1A1A1A' }} />
                  <Bar isAnimationActive={false} dataKey="Omzet" fill="#0B7A47" radius={[4, 4, 0, 0]} maxBarSize={14} />
                  <Bar isAnimationActive={false} dataKey="HPP" fill="#2272B5" radius={[4, 4, 0, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card title="Nilai stok menurut asal" subtitle="Qty sisa × HPP batch.">
          {stock.pie.length === 0 ? <Empty text="Belum ada stok." /> : (
            <>
              <div className="h-[170px]">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie isAnimationActive={false} data={stock.pie} dataKey="value" nameKey="name" innerRadius={50} outerRadius={78} paddingAngle={2} stroke="#fff" strokeWidth={2}>
                      {stock.pie.map((e) => <Cell key={e.key} fill={C[e.key]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => idr(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3E7E4', fontSize: 12.5 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-1.5 text-[13px] mt-2">
                {stock.pie.map((e) => (
                  <li key={e.key} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: C[e.key] }} />
                    <span className="flex-1">{e.name}</span><span className="num font-medium">{compact(e.value)}</span>
                    <span className="num text-muted w-12 text-right">{pct((e.value / stock.val) * 100, 0)}</span></li>))}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="grid xl:grid-cols-[1fr_360px] gap-4">
        <Card pad={false} title="HPP stok vs harga jual standar" subtitle="SKU dengan margin estimasi terendah ditampilkan paling atas.">
          {skuMargin.length === 0 ? <Empty text="Muncul setelah ada stok yang terhubung ke SKU dengan harga jual." /> : (
            <TableWrap max="none"><table className="tbl">
              <thead><tr><th>SKU</th><th className="r">HPP rata-rata/kg</th><th className="r">Harga jual</th><th className="r">Margin est.</th></tr></thead>
              <tbody>{skuMargin.map((r) => (
                <tr key={r.p.id}><td><span className="font-medium">{r.p.sku}</span> <span className="text-muted text-[12px]">{r.p.name}</span></td>
                  <td className="r num">{idr(r.hpp)}</td><td className="r num">{idr(r.sell)}</td>
                  <td className={cx('r num font-medium', r.margin < 0 ? 'text-danger' : r.margin < 15 ? 'text-[#8A5A00]' : 'text-brand')}>{pct(r.margin)}</td></tr>))}
              </tbody></table></TableWrap>
          )}
        </Card>
        <div className="space-y-4">
          <Card title="Perlu perhatian">
            <ul className="space-y-2 text-[13px]">
              {expiring.length === 0 && estimates === 0 && <li className="text-muted">Tidak ada peringatan.</li>}
              {expiring.slice(0, 5).map((b) => (
                <li key={b.id} className="flex items-start gap-2"><AlertTriangle size={15} className="text-danger mt-0.5 shrink-0" />
                  <span><b>{b.batch_code}</b> {b.material_name} ({kg(b.qty_kg)}) kedaluwarsa {date(b.expiry_date)}</span></li>))}
              {estimates > 0 && <li className="flex items-start gap-2"><AlertTriangle size={15} className="text-[#C98A12] mt-0.5 shrink-0" />
                <span>{estimates} batch masih memakai yield estimasi. <Badge tone="yellow">Cek di Stok</Badge></span></li>}
            </ul>
          </Card>
          <Card title="Akses cepat">
            <div className="grid grid-cols-2 gap-2">
              {[['pembelian', 'Pembelian', ShoppingCart], ['produksi', 'Produksi', Factory], ['hpp', 'Kalkulator HPP', Calculator],
                ['stok', 'Stok & batch', Boxes], ['penjualan', 'Penjualan', TrendingUp], ['master', 'Master data', Database]].map(([to, l, I]) => (
                <button key={to} onClick={() => go(to)} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2.5 text-[13px] hover:border-brand hover:bg-mint/40">
                  <I size={16} className="text-brand" />{l}</button>))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function addDays(d, k) { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + k); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
