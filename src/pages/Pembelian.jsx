import { useMemo, useState } from 'react';
import { ShoppingCart } from 'lucide-react';
import { useData, rpc } from '../lib/store';
import { idr, kg, n, date, today, ORIGIN_LABEL } from '../lib/format';
import { Card, Field, Input, NumInput, Select, Btn, Note, Badge, Empty, TableWrap, useToast } from '../components/ui';

const RCAT = [{ value: 'PEDAGING', label: 'Pedaging' }, { value: 'LOKAL', label: 'Lokal' }, { value: 'HYBRID', label: 'Hybrid' }];

export default function Pembelian({ go }) {
  const { tradingPrices, rabbitTiers, batches, canWrite, reload } = useData();
  const toast = useToast();
  const blank = { source: 'TRADING', supplier: '', tp: '', unit: '', qty: '', extra: '', cat: 'PEDAGING', avg: '', heads: '', date: today(), exp: '', note: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));

  const tpOpts = tradingPrices.filter((t) => t.is_active).map((t) => ({ value: t.id, label: `${t.code} · ${t.product_name} (${idr(t.price_per_kg)}/kg)` }));
  const tp = tradingPrices.find((t) => t.id === f.tp);
  const tier = f.source === 'LIVE_RABBIT' && f.avg !== ''
    ? rabbitTiers.find((t) => t.category === f.cat && n(f.avg) >= n(t.min_kg) && n(f.avg) <= n(t.max_kg)) : null;
  const masterPrice = f.source === 'TRADING' ? tp?.price_per_kg : tier?.price_per_kg;
  const price = f.unit !== '' ? n(f.unit) : n(masterPrice);
  const qty = f.source === 'LIVE_RABBIT' && f.qty === '' && f.avg !== '' && f.heads !== '' ? n(f.avg) * n(f.heads) : n(f.qty);
  const unitCost = qty > 0 ? price + n(f.extra) / qty : 0;

  const recent = useMemo(() => batches.filter((b) => b.origin === 'TRADING' || b.role === 'LIVE_RABBIT').slice(0, 50), [batches]);

  const submit = async (e) => {
    e.preventDefault();
    if (f.source === 'TRADING' && !f.tp) return toast('Pilih produk trading', 'error');
    if (f.source === 'LIVE_RABBIT' && !tier) return toast('Bobot rata-rata tidak masuk tier harga mana pun', 'error');
    if (!(qty > 0)) return toast('Isi total berat (kg)', 'error');
    setBusy(true);
    try {
      const b = await rpc('record_purchase', {
        p_source: f.source, p_supplier: f.supplier, p_qty_kg: qty, p_extra_cost: n(f.extra),
        p_trading_price_id: f.source === 'TRADING' ? f.tp : null,
        p_unit_price: f.unit === '' ? null : n(f.unit),
        p_rabbit_category: f.source === 'LIVE_RABBIT' ? f.cat : null,
        p_avg_weight_kg: f.source === 'LIVE_RABBIT' ? n(f.avg) : null,
        p_head_count: f.source === 'LIVE_RABBIT' && f.heads !== '' ? Math.round(n(f.heads)) : null,
        p_batch_date: f.date || today(), p_expiry_date: f.exp || null, p_note: f.note,
      });
      toast(`Pembelian tercatat · batch ${b.batch_code}`);
      setF({ ...blank, source: f.source, supplier: f.supplier, date: f.date });
      reload(['batches', 'movements']);
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="grid xl:grid-cols-[440px_1fr] gap-4 items-start">
      <Card title="Catat pembelian" subtitle="Setiap pembelian membuat Batch ID unik untuk pelacakan stok dan HPP.">
        {!canWrite ? <Note>Peran Anda hanya bisa melihat. Pencatatan dilakukan oleh admin/operator.</Note> : (
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {[['TRADING', 'Trading (produk jadi)'], ['LIVE_RABBIT', 'Kelinci hidup']].map(([v, l]) => (
                <button type="button" key={v} onClick={() => setF((s) => ({ ...s, source: v, unit: '' }))}
                  className={`h-10 rounded-lg border text-[13px] font-medium ${f.source === v ? 'border-brand bg-mint text-brand-dark' : 'border-line text-muted'}`}>{l}</button>
              ))}
            </div>
            <Field label="Pemasok / mitra"><Input required maxLength={120} value={f.supplier} onChange={set('supplier')} placeholder="Nama pemasok atau peternak mitra" /></Field>
            {f.source === 'TRADING' ? (
              tpOpts.length === 0
                ? <Note tone="warn">Belum ada harga trading. <button type="button" className="underline" onClick={() => go('master')}>Isi di Master Data</button>.</Note>
                : <Field label="Produk trading"><Select value={f.tp} onChange={set('tp')} options={tpOpts} placeholder="Pilih produk" /></Field>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Kategori"><Select value={f.cat} onChange={set('cat')} options={RCAT} /></Field>
                  <Field label="Bobot rata-rata/ekor (kg)"><NumInput value={f.avg} onChange={set('avg')} min="0" /></Field>
                </div>
                <Field label="Jumlah ekor"><NumInput value={f.heads} onChange={set('heads')} min="0" step="1" /></Field>
                {f.avg !== '' && (tier
                  ? <Note tone="ok">Tier {tier.label || `${tier.min_kg}–${tier.max_kg} kg`} · {idr(tier.price_per_kg)}/kg hidup</Note>
                  : <Note tone="warn">Bobot {f.avg} kg tidak masuk tier {f.cat.toLowerCase()}. Lengkapi tier di Master Data.</Note>)}
              </>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Total berat (kg)" hint={f.source === 'LIVE_RABBIT' && f.qty === '' && qty > 0 ? `Otomatis: ${kg(qty)}` : undefined}>
                <NumInput value={f.qty} onChange={set('qty')} min="0" required={f.source === 'TRADING'} /></Field>
              <Field label="Harga faktur / kg" hint={masterPrice != null ? `Kosongkan = harga master ${idr(masterPrice)}` : undefined}>
                <NumInput value={f.unit} onChange={set('unit')} min="0" /></Field>
            </div>
            <Field label="Biaya tambahan (ongkir, bongkar, dll.)" hint="Dibagi rata ke setiap kg."><NumInput value={f.extra} onChange={set('extra')} min="0" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tanggal terima"><Input type="date" value={f.date} onChange={set('date')} required /></Field>
              <Field label="Kedaluwarsa (opsional)"><Input type="date" value={f.exp} onChange={set('exp')} /></Field>
            </div>
            <Field label="Catatan"><Input maxLength={300} value={f.note} onChange={set('note')} placeholder="No. nota pemasok, kondisi barang, dll." /></Field>
            <div className="rounded-lg bg-canvas border border-line p-3 text-[13px] space-y-1">
              <div className="flex justify-between"><span className="text-muted">Nilai barang</span><span className="num">{idr(price * qty)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Biaya tambahan</span><span className="num">{idr(f.extra)}</span></div>
              <div className="flex justify-between font-bold text-[14px] pt-1 border-t border-line"><span>HPP batch / kg</span><span className="num">{idr(unitCost)}</span></div>
            </div>
            <Btn type="submit" icon={ShoppingCart} loading={busy} className="w-full justify-center">Simpan pembelian</Btn>
          </form>
        )}
      </Card>

      <Card pad={false} title="Pembelian terakhir" subtitle="Batch dari pembelian trading dan kelinci hidup.">
        {recent.length === 0 ? <Empty text="Pembelian yang disimpan akan muncul di sini." /> : (
          <TableWrap max="680px">
            <table className="tbl">
              <thead><tr><th>Tanggal</th><th>Batch</th><th>Barang</th><th>Pemasok</th><th className="r">Awal</th><th className="r">Sisa</th><th className="r">HPP/kg</th><th className="r">Nilai beli</th></tr></thead>
              <tbody>{recent.map((b) => (
                <tr key={b.id}>
                  <td>{date(b.batch_date)}</td>
                  <td className="font-medium whitespace-nowrap">{b.batch_code}</td>
                  <td>{b.material_name}<div className="mt-0.5"><Badge tone={b.role === 'LIVE_RABBIT' ? 'yellow' : 'blue'}>{b.role === 'LIVE_RABBIT' ? 'Kelinci hidup' : ORIGIN_LABEL[b.origin]}</Badge>{b.head_count ? <span className="text-muted text-[12px] ml-1">{b.head_count} ekor</span> : null}</div></td>
                  <td>{b.supplier}</td>
                  <td className="r num">{kg(b.qty_initial_kg)}</td>
                  <td className="r num">{kg(b.qty_kg)}</td>
                  <td className="r num">{idr(b.unit_cost)}</td>
                  <td className="r num">{idr(n(b.qty_initial_kg) * n(b.unit_cost))}</td>
                </tr>))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
