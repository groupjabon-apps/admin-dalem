import { useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { ShoppingBag, Wallet, Users, Repeat, GraduationCap, Handshake, AlertTriangle } from 'lucide-react';
import { useData } from '../lib/store';
import { idr, compact, fmtNum, n, pct } from '../lib/format';
import { Card, Stat, Spinner, Note, Badge, TableWrap } from '../components/ui';
import { PAID_STATUSES, Pill, fetchAll } from './shared';

const ORANGE = '#EA580C';
const axis = { fontSize: 11, fill: '#64748B' };
const tip = { contentStyle: { borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }, cursor: { fill: '#FFF7ED' } };

export default function Analitik() {
  const { batches } = useData();
  const [days, setDays] = useState(30);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    const since = new Date(Date.now() - 180 * 864e5).toISOString();
    Promise.all([
      fetchAll((s) => s.from('orders').select('id,user_id,status,total,subtotal,created_at,paid_at,method').gte('created_at', since).order('created_at')),
      fetchAll((s) => s.from('order_items').select('order_id,title,qty,unit,line_total,product_id,catalog_item_id, orders!inner(created_at)').gte('orders.created_at', since).order('id')),
      fetchAll((s) => s.from('catalog_items').select('id,title,product_id,unit,stock_mode,stock_manual,is_published').order('id')),
      fetchAll((s) => s.rpc('admin_list_customers')).catch(() => []),
      fetchAll((s) => s.from('certificates').select('id,issued_at').gte('issued_at', since).order('id')),
      fetchAll((s) => s.from('lesson_progress').select('user_id,completed_at').gte('completed_at', since).order('completed_at')),
      fetchAll((s) => s.from('partner_applications').select('status,created_at').order('created_at')),
    ]).then(([orders, items, cat, cust, cert, prog, part]) => {
      setD({ orders, items, cat, cust: cust || [], cert, prog, part });
    }).catch((e) => setErr(e.message || 'Gagal memuat analitik'));
  }, []);

  const a = useMemo(() => {
    if (!d) return null;
    const from = Date.now() - days * 864e5;
    const inRange = (x) => new Date(x).getTime() >= from;
    const orders = d.orders.filter((o) => inRange(o.created_at));
    const paid = orders.filter((o) => PAID_STATUSES.includes(o.status));
    const revenue = paid.reduce((s, o) => s + n(o.total), 0);
    const paidIds = new Set(paid.map((o) => o.id));
    const byUser = {};
    d.orders.filter((o) => PAID_STATUSES.includes(o.status)).forEach((o) => { byUser[o.user_id] = (byUser[o.user_id] || 0) + 1; });
    const buyers = Object.keys(byUser).length;
    const repeat = Object.values(byUser).filter((c) => c >= 2).length;

    // omzet harian
    const daily = [];
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 864e5); const key = dt.toISOString().slice(0, 10);
      daily.push({ key, label: `${dt.getDate()}/${dt.getMonth() + 1}`, omzet: 0, pesanan: 0 });
    }
    const idx = Object.fromEntries(daily.map((x, i) => [x.key, i]));
    paid.forEach((o) => { const k = new Date(o.created_at).toISOString().slice(0, 10); if (idx[k] != null) { daily[idx[k]].omzet += n(o.total); daily[idx[k]].pesanan += 1; } });

    // corong
    const created = orders.length;
    const funnel = [
      { tahap: 'Pesanan dibuat', jumlah: created },
      { tahap: 'Bukti bayar dikirim', jumlah: orders.filter((o) => o.status !== 'PENDING_PAYMENT' && !(o.status === 'CANCELLED' && !o.paid_at)).length },
      { tahap: 'Dibayar', jumlah: paid.length },
      { tahap: 'Selesai', jumlah: orders.filter((o) => o.status === 'COMPLETED').length },
    ];

    // produk terlaris
    const prod = {};
    d.items.filter((i) => paidIds.has(i.order_id)).forEach((i) => {
      const p = (prod[i.title] ||= { title: i.title, omzet: 0, qty: 0, unit: i.unit }); p.omzet += n(i.line_total); p.qty += n(i.qty);
    });
    const top = Object.values(prod).sort((x, y) => y.omzet - x.omzet).slice(0, 8);

    // jam ramai
    const hours = Array.from({ length: 24 }, (_, h) => ({ jam: String(h).padStart(2, '0'), pesanan: 0 }));
    orders.forEach((o) => { hours[new Date(o.created_at).getHours()].pesanan += 1; });

    // proyeksi stok habis (kecepatan jual 14 hari terakhir)
    const from14 = Date.now() - 14 * 864e5;
    const paid14 = new Set(d.orders.filter((o) => PAID_STATUSES.includes(o.status) && new Date(o.created_at).getTime() >= from14).map((o) => o.id));
    const proj = d.cat.filter((c) => c.is_published).map((c) => {
      const sold = d.items.filter((i) => i.catalog_item_id === c.id && paid14.has(i.order_id)).reduce((s, i) => s + n(i.qty), 0);
      const stock = c.stock_mode === 'MANUAL' ? n(c.stock_manual) : batches.filter((b) => b.product_id === c.product_id && b.role !== 'LIVE_RABBIT').reduce((s, b) => s + n(b.qty_kg), 0);
      const perDay = sold / 14;
      return { ...c, sold, stock, perDay, daysLeft: perDay > 0 ? stock / perDay : Infinity };
    }).sort((x, y) => x.daysLeft - y.daysLeft);

    const newCust = d.cust.filter((c) => inRange(c.created_at)).length;
    const learners = new Set(d.prog.filter((p) => inRange(p.completed_at)).map((p) => p.user_id)).size;
    return {
      revenue, orders: created, paid: paid.length, aov: paid.length ? revenue / paid.length : 0, conv: created ? (paid.length / created) * 100 : 0,
      buyers, repeatRate: buyers ? (repeat / buyers) * 100 : 0, daily, funnel, top, hours, proj, newCust, learners,
      certs: d.cert.filter((c) => inRange(c.issued_at)).length, partnersNew: d.part.filter((p) => inRange(p.created_at)).length,
      partnersOpen: d.part.filter((p) => ['SUBMITTED', 'SURVEY'].includes(p.status)).length,
    };
  }, [d, days, batches]);

  if (err) return <Note tone="error">{err}</Note>;
  if (!a) return <Spinner />;

  const insights = [];
  if (a.top[0]) insights.push(`Produk terlaris ${days} hari terakhir: ${a.top[0].title} (${idr(a.top[0].omzet)}).`);
  const urgent = a.proj.filter((p) => p.daysLeft < 7);
  if (urgent.length) insights.push(`${urgent.length} produk diperkirakan habis < 7 hari: ${urgent.slice(0, 3).map((p) => p.title).join(', ')}. Jadwalkan pembelian/produksi.`);
  if (a.orders >= 5 && a.conv < 50) insights.push(`Hanya ${pct(a.conv, 0)} pesanan yang dibayar. Pertimbangkan pengingat WhatsApp untuk pesanan "Menunggu bayar".`);
  const peak = [...a.hours].sort((x, y) => y.pesanan - x.pesanan)[0];
  if (peak?.pesanan > 0) insights.push(`Jam paling ramai: ${peak.jam}.00. Pastikan admin siaga verifikasi pembayaran di jam ini.`);
  if (a.buyers >= 5) insights.push(`${pct(a.repeatRate, 0)} pembeli sudah belanja ≥ 2 kali.${a.repeatRate < 25 ? ' Voucher belanja kedua bisa menaikkan angka ini.' : ''}`);
  if (a.partnersOpen) insights.push(`${a.partnersOpen} pengajuan mitra menunggu tindak lanjut.`);

  return (
    <div className="space-y-4">
      <div className="flex gap-2">{[7, 30, 90].map((x) => <Pill key={x} active={days === x} onClick={() => setDays(x)}>{x} hari</Pill>)}</div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="Omzet aplikasi (dibayar)" value={compact(a.revenue)} sub={`${a.paid} pesanan dibayar`} icon={Wallet} />
        <Stat label="Pesanan dibuat" value={fmtNum(a.orders)} sub={`${pct(a.conv, 0)} jadi dibayar`} icon={ShoppingBag} />
        <Stat label="Rata-rata per pesanan" value={idr(a.aov)} sub={`${a.newCust} pelanggan baru`} icon={Users} />
        <Stat label="Pembeli berulang" value={pct(a.repeatRate, 0)} sub={`dari ${a.buyers} pembeli (semua waktu)`} icon={Repeat} />
      </div>

      {insights.length > 0 && (
        <Card title="Catatan otomatis">
          <ul className="space-y-1.5 text-[13.5px] list-disc pl-5">{insights.map((t) => <li key={t}>{t}</li>)}</ul>
        </Card>
      )}

      <div className="grid xl:grid-cols-2 gap-4">
        <Card title={`Omzet harian dari aplikasi, ${days} hari terakhir`} subtitle="Hanya pesanan yang sudah dibayar">
          <div className="h-64"><ResponsiveContainer><BarChart data={a.daily} margin={{ left: 0, right: 8 }}>
            <CartesianGrid vertical={false} stroke="#F1F5F9" /><XAxis dataKey="label" tick={axis} interval="preserveStartEnd" minTickGap={18} />
            <YAxis tick={axis} tickFormatter={(v) => compact(v).replace('Rp', '')} width={56} />
            <Tooltip {...tip} formatter={(v, k) => (k === 'omzet' ? [idr(v), 'Omzet'] : [v, 'Pesanan'])} labelFormatter={(l) => `Tanggal ${l}`} />
            <Bar dataKey="omzet" fill={ORANGE} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Corong pesanan" subtitle="Berapa pesanan yang lanjut di setiap tahap">
          <div className="h-64"><ResponsiveContainer><BarChart data={a.funnel} layout="vertical" margin={{ left: 20, right: 30 }}>
            <XAxis type="number" tick={axis} allowDecimals={false} /><YAxis type="category" dataKey="tahap" tick={axis} width={130} />
            <Tooltip {...tip} formatter={(v) => [v, 'Pesanan']} />
            <Bar dataKey="jumlah" fill={ORANGE} radius={[0, 4, 4, 0]} maxBarSize={26} label={{ position: 'right', fontSize: 12, fill: '#111827' }} />
          </BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Produk terlaris menurut omzet" subtitle={`${days} hari terakhir`}>
          {!a.top.length ? <p className="text-muted text-[13px]">Belum ada penjualan.</p> : (
            <div className="h-64"><ResponsiveContainer><BarChart data={a.top} layout="vertical" margin={{ left: 10, right: 40 }}>
              <XAxis type="number" tick={axis} tickFormatter={(v) => compact(v).replace('Rp', '')} /><YAxis type="category" dataKey="title" tick={axis} width={150} />
              <Tooltip {...tip} formatter={(v, k, p) => [`${idr(v)} · ${fmtNum(p.payload.qty)} ${p.payload.unit}`, 'Omzet']} />
              <Bar dataKey="omzet" fill={ORANGE} radius={[0, 4, 4, 0]} maxBarSize={22} />
            </BarChart></ResponsiveContainer></div>
          )}
        </Card>
        <Card title="Jam pesanan masuk" subtitle="Jumlah pesanan per jam (waktu perangkat admin)">
          <div className="h-64"><ResponsiveContainer><BarChart data={a.hours} margin={{ right: 8 }}>
            <CartesianGrid vertical={false} stroke="#F1F5F9" /><XAxis dataKey="jam" tick={axis} interval={2} /><YAxis tick={axis} allowDecimals={false} width={30} />
            <Tooltip {...tip} formatter={(v) => [v, 'Pesanan']} labelFormatter={(l) => `Pukul ${l}.00`} />
            <Bar dataKey="pesanan" fill={ORANGE} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart></ResponsiveContainer></div>
        </Card>
      </div>

      <Card pad={false} title="Proyeksi stok habis" subtitle="Kecepatan jual = rata-rata 14 hari terakhir dari pesanan aplikasi yang dibayar. Penjualan offline tidak ikut dihitung.">
        <TableWrap><table className="tbl"><thead><tr><th>Produk</th><th className="r">Stok</th><th className="r">Terjual 14 hari</th><th className="r">Per hari</th><th>Perkiraan habis</th></tr></thead>
          <tbody>{a.proj.map((p) => <tr key={p.id}><td className="font-medium">{p.title}</td><td className="r num">{fmtNum(p.stock)} {p.unit}</td><td className="r num">{fmtNum(p.sold)}</td>
            <td className="r num">{fmtNum(p.perDay)}</td>
            <td>{p.daysLeft === Infinity ? <span className="text-muted">Belum ada penjualan</span> : p.daysLeft < 7
              ? <Badge tone="red"><AlertTriangle size={12} className="mr-1" />± {Math.floor(p.daysLeft)} hari</Badge> : <Badge tone={p.daysLeft < 14 ? 'yellow' : 'green'}>± {Math.floor(p.daysLeft)} hari</Badge>}</td></tr>)}</tbody></table></TableWrap>
      </Card>

      <div className="grid sm:grid-cols-3 gap-3">
        <Stat label="Peserta belajar aktif" value={fmtNum(a.learners)} sub={`${days} hari terakhir`} icon={GraduationCap} />
        <Stat label="Sertifikat terbit" value={fmtNum(a.certs)} sub={`${days} hari terakhir`} icon={GraduationCap} />
        <Stat label="Pengajuan mitra baru" value={fmtNum(a.partnersNew)} sub={`${a.partnersOpen} menunggu tindak lanjut`} icon={Handshake} />
      </div>
    </div>
  );
}
