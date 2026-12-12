import { useMemo, useState } from 'react';
import { Plus, Trash2, Wand2, Factory, BookmarkCheck, RotateCcw } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData, rpc } from '../lib/store';
import { idr, kg, n, pct, today, ORIGIN_LABEL, ROLE_LABEL, BASIS_LABEL } from '../lib/format';
import { Card, Field, NumInput, Select, Btn, Note, Badge, Input, Toggle, useToast, cx } from './ui';

let seq = 0;
const newLine = (p = {}) => ({ key: ++seq, batchId: '', pct: '', label: '', ...p });

/** mode: 'post' (posting produksi nyata) | 'whatif' (kalkulator & simulasi) */
export default function MixBuilder({ mode }) {
  const { products, stockBatches, directCosts, canWrite, reload } = useData();
  const toast = useToast();
  const whatif = mode === 'whatif';
  const [productId, setProductId] = useState('');
  const [outKg, setOutKg] = useState('');
  const [loss, setLoss] = useState('');
  const [lines, setLines] = useState([newLine()]);
  const [costSel, setCostSel] = useState({});
  const [manual, setManual] = useState({ name: '', amount: '' });
  const [shift, setShift] = useState(0);
  const [sellOverride, setSellOverride] = useState('');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const usable = useMemo(() => stockBatches.filter((b) => b.role !== 'LIVE_RABBIT'), [stockBatches]);
  const bById = useMemo(() => Object.fromEntries(usable.map((b) => [b.id, b])), [usable]);
  const product = products.find((p) => p.id === productId);
  const activeCosts = directCosts.filter((c) => c.is_active && c.basis !== 'PER_HEAD');

  const calc = useMemo(() => {
    const output = n(outKg);
    const inputTotal = output / Math.max(0.01, 1 - n(loss) / 100);
    const pctSum = lines.reduce((s, l) => s + n(l.pct), 0);
    const need = {};
    const rows = lines.map((l) => {
      const b = bById[l.batchId];
      const q = inputTotal * n(l.pct) / 100;
      const unit = b ? n(b.unit_cost) * (whatif ? 1 + n(shift) / 100 : 1) : 0;
      if (b) need[b.id] = (need[b.id] || 0) + q;
      return { ...l, b, q, unit, cost: q * unit };
    });
    const shortages = Object.entries(need).filter(([id, q]) => q > n(bById[id]?.qty_kg) + 1e-6).map(([id, q]) => ({ b: bById[id], q }));
    const extras = activeCosts.filter((c) => costSel[c.id]).map((c) => {
      const amt = c.basis === 'PER_KG_OUTPUT' ? n(c.amount) * output : c.basis === 'PER_KG_INPUT' ? n(c.amount) * inputTotal : n(c.amount);
      return { name: `${c.name} (${idr(c.amount)} ${BASIS_LABEL[c.basis]})`, amount: Math.round(amt) };
    });
    if (n(manual.amount) > 0) extras.push({ name: manual.name.trim() || 'Biaya lain', amount: Math.round(n(manual.amount)) });
    const material = rows.reduce((s, r) => s + r.cost, 0);
    const extra = extras.reduce((s, e) => s + e.amount, 0);
    const total = material + extra;
    const perKg = output > 0 ? total / output : 0;
    const sell = sellOverride !== '' ? n(sellOverride) : n(product?.selling_price);
    const gp = sell - perKg;
    return { output, inputTotal, pctSum, rows, shortages, extras, material, extra, total, perKg, sell, gp, margin: sell ? (gp / sell) * 100 : 0 };
  }, [outKg, loss, lines, bById, whatif, shift, activeCosts, costSel, manual, sellOverride, product]);

  const setLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const template = () => {
    const pick = (role) => usable.find((b) => b.role === role)?.id || '';
    setLines([newLine({ label: 'Daging', pct: 85, batchId: pick('MEAT') }), newLine({ label: 'Hati / ginjal', pct: 10, batchId: pick('ORGAN') }),
      newLine({ label: 'Lemak', pct: 5, batchId: pick('FAT') })]);
  };
  const reset = () => { setLines([newLine()]); setShift(0); setSellOverride(''); setCostSel({}); setManual({ name: '', amount: '' }); };

  const ready = product && calc.output > 0 && Math.abs(calc.pctSum - 100) < 0.01 && calc.rows.every((r) => r.b);
  const breakdown = () => [
    ...calc.rows.map((r) => ({ label: `${r.label || r.b?.material_name} (${pct(r.pct, 2)})`, batch: `${r.b?.batch_code} · ${ORIGIN_LABEL[r.b?.origin]}`,
      cost: Math.round(r.cost), note: `${kg(r.q)} × ${idr(r.unit)}/kg` })),
    ...calc.extras.map((e) => ({ label: e.name, batch: '-', cost: e.amount, note: 'biaya proses' })),
  ];

  const post = async () => {
    if (calc.shortages.length) return toast('Stok batch tidak cukup', 'error');
    setBusy(true);
    try {
      const run = await rpc('post_reprocess', {
        p_output_product_id: productId, p_output_kg: calc.output,
        p_lines: calc.rows.map((r) => ({ batch_id: r.b.id, qty_kg: Number(r.q.toFixed(4)) })),
        p_extra_costs: calc.extras, p_run_date: date, p_note: note,
      });
      toast(`Produksi ${run.run_code} terposting · batch ${run.outputs?.[0]?.batch_code}`);
      reset(); reload(['batches', 'movements', 'runs']);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  const snapshot = async () => {
    setBusy(true);
    const { error } = await supabase.from('hpp_snapshots').insert({
      sku_code: product.sku, sku_name: product.name,
      scenario: whatif ? `Simulasi${n(shift) ? ` harga bahan ${shift > 0 ? '+' : ''}${shift}%` : ''}` : 'Rencana produksi',
      qty_kg: calc.output, total_hpp: Math.round(calc.total), hpp_per_kg: Math.round(calc.perKg), selling_price: Math.round(calc.sell),
      breakdown: breakdown(), is_whatif: whatif && (n(shift) !== 0 || sellOverride !== ''),
    });
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Snapshot HPP disimpan (lihat menu Laporan)'); reload(['snapshots']);
  };

  return (
    <div className="grid xl:grid-cols-[1fr_380px] gap-4 items-start">
      <Card title={whatif ? 'Kalkulator HPP universal' : 'Reproses / raw mix'}
        subtitle={whatif ? 'Hitung HPP dari batch nyata untuk skenario trading, produksi sendiri, reproses, maupun campuran, tanpa mengubah stok.'
          : 'Gabungkan beberapa batch menjadi produk baru (mis. Raw Mix 85% daging, 10% hati/ginjal, 5% lemak). Stok bahan langsung berkurang.'}
        actions={<><Btn size="sm" variant="soft" icon={Wand2} onClick={template}>Template 85/10/5</Btn><Btn size="sm" variant="ghost" icon={RotateCcw} onClick={reset}>Reset</Btn></>}>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Produk output" className="sm:col-span-2">
            <Select value={productId} onChange={(e) => setProductId(e.target.value)} placeholder="Pilih SKU"
              options={products.filter((p) => p.status === 'ACTIVE').map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }))} />
          </Field>
          <Field label="Total output (kg)"><NumInput value={outKg} onChange={setOutKg} min="0" placeholder="mis. 115" /></Field>
          <Field label="Susut proses (%)" hint="Bahan yang hilang saat proses; 0 bila berat input = output."><NumInput value={loss} onChange={setLoss} min="0" max="90" /></Field>
          {!whatif && <Field label="Tanggal produksi"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
          {!whatif && <Field label="Catatan"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <h4 className="font-medium">Komposisi bahan</h4>
          <Badge tone={Math.abs(calc.pctSum - 100) < 0.01 ? 'green' : 'red'}>Total {pct(calc.pctSum, 2)}</Badge>
        </div>
        {usable.length === 0 && <Note tone="warn" className="mt-2">Belum ada batch bahan yang tersedia. Catat pembelian atau hasil potong dulu.</Note>}
        <div className="mt-2 space-y-2">
          {calc.rows.map((r) => (
            <div key={r.key} className="grid grid-cols-[1fr_92px_36px] sm:grid-cols-[150px_1fr_92px_130px_36px] gap-2 items-center rounded-lg border border-line p-2">
              <input className="inp inp-sm hidden sm:block" placeholder="Komponen" value={r.label} maxLength={60} onChange={(e) => setLine(r.key, { label: e.target.value })} />
              <select className="inp inp-sm" value={r.batchId} onChange={(e) => setLine(r.key, { batchId: e.target.value })}>
                <option value="">Pilih batch…</option>
                {usable.map((b) => <option key={b.id} value={b.id}>{b.batch_code} · {b.material_name} · {idr(b.unit_cost)}/kg · sisa {kg(b.qty_kg)}</option>)}
              </select>
              <div className="relative"><input className="inp inp-sm num text-right pr-6" type="number" step="any" min="0" value={r.pct}
                onChange={(e) => setLine(r.key, { pct: e.target.value })} /><span className="absolute right-2 top-1/2 -translate-y-1/2 text-muted text-[12px]">%</span></div>
              <div className="hidden sm:block text-right text-[12.5px] num leading-tight"><div>{kg(r.q)}</div><div className="text-muted">{idr(r.cost)}</div></div>
              <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus baris" onClick={() => setLines((ls) => ls.length > 1 ? ls.filter((x) => x.key !== r.key) : ls)} />
            </div>
          ))}
          <Btn size="sm" variant="secondary" icon={Plus} onClick={() => setLines((ls) => [...ls, newLine()])}>Tambah bahan</Btn>
        </div>
        {calc.shortages.map((s) => <Note key={s.b.id} tone="error" className="mt-2">Stok {s.b.batch_code} hanya {kg(s.b.qty_kg)}, dibutuhkan {kg(s.q)}.</Note>)}

        <h4 className="font-medium mt-5 mb-2">Biaya proses</h4>
        {activeCosts.length === 0 ? <p className="text-muted text-[13px]">Belum ada biaya proses di Master Data.</p> : (
          <div className="grid sm:grid-cols-2 gap-2">
            {activeCosts.map((c) => (
              <label key={c.id} className={cx('flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer text-[13px]', costSel[c.id] ? 'border-brand bg-mint/50' : 'border-line')}>
                <input type="checkbox" className="accent-[#0B7A47]" checked={!!costSel[c.id]} onChange={(e) => setCostSel((s) => ({ ...s, [c.id]: e.target.checked }))} />
                <span className="flex-1">{c.name}</span><span className="text-muted num">{idr(c.amount)} {BASIS_LABEL[c.basis]}</span>
              </label>
            ))}
          </div>
        )}
        <div className="grid grid-cols-[1fr_160px] gap-2 mt-2">
          <Input placeholder="Biaya lain (nama)" maxLength={80} value={manual.name} onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))} />
          <NumInput placeholder="Nominal" value={manual.amount} onChange={(v) => setManual((m) => ({ ...m, amount: v }))} min="0" />
        </div>

        {whatif && (
          <div className="mt-5 rounded-xl border border-promo/60 bg-[#FFF9EC] p-4">
            <div className="font-medium text-[#7A4F00]">Simulasi what-if</div>
            <p className="text-[12.5px] text-[#7A4F00]/80 mb-3">Hanya memengaruhi hitungan di layar; master harga & stok tidak berubah.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={`Perubahan harga bahan: ${n(shift) > 0 ? '+' : ''}${shift}%`}>
                <input type="range" min="-30" max="50" step="1" value={shift} onChange={(e) => setShift(Number(e.target.value))} className="w-full accent-[#0B7A47]" />
              </Field>
              <Field label="Harga jual uji (Rp/kg)" hint={product ? `Standar: ${idr(product.selling_price)}` : undefined}>
                <NumInput value={sellOverride} onChange={setSellOverride} min="0" /></Field>
            </div>
          </div>
        )}
      </Card>

      <div className="xl:sticky xl:top-20 space-y-4">
        <Card title="Hasil HPP" actions={<Badge tone={whatif ? 'yellow' : 'green'}>{whatif ? 'Kalkulasi' : 'Posting produksi'}</Badge>}>
          <div className="text-muted text-[12.5px]">HPP per kg</div>
          <div className="text-[30px] font-bold num tracking-tight">{idr(calc.perKg)}</div>
          <div className="text-[13px] text-muted">Total {idr(calc.total)} untuk {kg(calc.output)}</div>
          <div className="mt-4 space-y-1.5 text-[13px]">
            <Row l="Bahan baku" v={idr(calc.material)} />
            <Row l="Biaya proses" v={idr(calc.extra)} />
            <Row l="Kebutuhan bahan" v={kg(calc.inputTotal)} />
            <Row l="Harga jual" v={calc.sell ? `${idr(calc.sell)}/kg` : '—'} />
            <Row l="Laba kotor / kg" v={idr(calc.gp)} cls={calc.gp < 0 ? 'text-danger' : 'text-brand'} />
            <Row l="Margin kotor" v={calc.sell ? pct(calc.margin) : '—'} cls={calc.margin < 0 ? 'text-danger' : ''} b />
          </div>
          {!product && <Note className="mt-4">Pilih produk output untuk mulai.</Note>}
          {product && Math.abs(calc.pctSum - 100) >= 0.01 && <Note tone="warn" className="mt-4">Total komposisi harus 100%.</Note>}
          {canWrite && (
            <div className="mt-4 grid gap-2">
              {!whatif && <Btn icon={Factory} loading={busy} disabled={!ready || calc.shortages.length > 0} onClick={post} className="justify-center">Posting produksi</Btn>}
              <Btn variant="secondary" icon={BookmarkCheck} loading={busy} disabled={!ready} onClick={snapshot} className="justify-center">Simpan snapshot HPP</Btn>
            </div>
          )}
        </Card>
        {ready && (
          <Card title="Jejak HPP" subtitle="Asal biaya per komponen dan batch sumber.">
            <ol className="space-y-2.5 text-[13px]">
              {breakdown().map((x, i) => (
                <li key={i} className="flex gap-3"><span className="h-5 w-5 rounded-full bg-mint text-brand text-[11px] flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                  <div className="flex-1"><div className="flex justify-between gap-2"><span className="font-medium">{x.label}</span><span className="num">{idr(x.cost)}</span></div>
                    <div className="text-muted text-[12px]">{x.batch !== '-' ? `${x.batch} · ` : ''}{x.note}</div></div></li>
              ))}
            </ol>
          </Card>
        )}
      </div>
    </div>
  );
}

function Row({ l, v, cls, b }) {
  return <div className={cx('flex justify-between', b && 'pt-1.5 border-t border-line font-bold')}><span className="text-muted">{l}</span><span className={cx('num', cls)}>{v}</span></div>;
}
export { ROLE_LABEL };
