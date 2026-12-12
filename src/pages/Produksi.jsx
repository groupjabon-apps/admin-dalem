import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Factory, ChevronDown, ChevronRight } from 'lucide-react';
import { useData, rpc } from '../lib/store';
import { idr, kg, n, pct, date, today, ROLE_LABEL, BASIS_LABEL } from '../lib/format';
import { Card, Tabs, Field, NumInput, Select, Input, Btn, Note, Badge, Empty, TableWrap, Toggle, useToast, cx } from '../components/ui';
import MixBuilder from '../components/MixBuilder';

export default function Produksi() {
  const [tab, setTab] = useState('joint');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'joint', label: 'Potong & deboning (joint cost)' }, { value: 'mix', label: 'Reproses / raw mix' }, { value: 'riwayat', label: 'Riwayat produksi' }]} />
      {tab === 'joint' && <Joint />}
      {tab === 'mix' && <MixBuilder mode="post" />}
      {tab === 'riwayat' && <Riwayat />}
    </div>
  );
}

const ROLES = Object.entries(ROLE_LABEL).filter(([v]) => v !== 'LIVE_RABBIT').map(([value, label]) => ({ value, label }));
let k = 0;

function Joint() {
  const { stockBatches, yields, products, directCosts, canWrite, reload } = useData();
  const toast = useToast();
  const [type, setType] = useState('SLAUGHTER');
  const [batchId, setBatchId] = useState('');
  const [inKg, setInKg] = useState('');
  const [heads, setHeads] = useState('');
  const [mode, setMode] = useState('NRV');
  const [actual, setActual] = useState(false);
  const [costSel, setCostSel] = useState({});
  const [manual, setManual] = useState('');
  const [outs, setOuts] = useState([]);
  const [runDate, setRunDate] = useState(today());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const inputRole = type === 'SLAUGHTER' ? 'LIVE_RABBIT' : 'CARCASS';
  const stage = type === 'SLAUGHTER' ? 'LIVE_TO_CARCASS' : 'CARCASS_DEBONING';
  const candidates = stockBatches.filter((b) => b.role === inputRole);
  const batch = candidates.find((b) => b.id === batchId);
  const stageYields = useMemo(() => yields.filter((y) => y.stage === stage), [yields, stage]);

  const loadYields = () => setOuts(stageYields.map((y) => ({ key: ++k, name: y.name, pct: n(y.pct), qty: '', price: n(y.est_market_price),
    sellable: y.is_sellable, role: y.output_role, product_id: y.product_id || '' })));
  useEffect(() => { loadYields(); setBatchId(''); setInKg(''); setHeads(''); /* eslint-disable-next-line */ }, [type, stageYields]);
  useEffect(() => {
    if (!batch) return;
    setInKg(String(n(batch.qty_kg)));
    setHeads(batch.head_count ? String(Math.round(batch.head_count * n(batch.qty_kg) / n(batch.qty_initial_kg))) : '');
  }, [batch?.id]); // eslint-disable-line

  const costs = directCosts.filter((c) => c.is_active && c.basis !== 'PER_KG_OUTPUT');
  const calc = useMemo(() => {
    const input = n(inKg);
    const rows = outs.map((o) => ({ ...o, q: o.qty !== '' ? n(o.qty) : (input * n(o.pct)) / 100 }));
    const extraItems = costs.filter((c) => costSel[c.id]).map((c) => c.basis === 'PER_HEAD' ? n(c.amount) * n(heads) : c.basis === 'PER_KG_INPUT' ? n(c.amount) * input : n(c.amount));
    const extra = extraItems.reduce((s, x) => s + x, 0) + n(manual);
    const material = batch ? input * n(batch.unit_cost) : 0;
    const joint = material + extra;
    const basisOf = (r) => (r.sellable && r.q > 0 ? (mode === 'NRV' ? r.q * n(r.price) : r.q) : 0);
    const basisTotal = rows.reduce((s, r) => s + basisOf(r), 0);
    const alloc = rows.map((r) => {
      const share = basisTotal > 0 ? basisOf(r) / basisTotal : 0;
      const cost = joint * share;
      return { ...r, share, cost, perKg: r.q > 0 && share > 0 ? cost / r.q : 0 };
    });
    const outKg = rows.reduce((s, r) => s + r.q, 0);
    return { input, extra, material, joint, alloc, basisTotal, outKg, diff: input - outKg };
  }, [inKg, outs, costs, costSel, heads, manual, batch, mode]);

  const setOut = (key, patch) => setOuts((s) => s.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const over = calc.outKg > calc.input * 1.0001;
  const ready = batch && calc.input > 0 && calc.input <= n(batch.qty_kg) + 1e-6 && calc.basisTotal > 0 && !over;

  const post = async () => {
    setBusy(true);
    try {
      const run = await rpc('post_joint_process', {
        p_run_type: type, p_input_batch_id: batch.id, p_input_kg: calc.input, p_extra_cost: Math.round(calc.extra), p_alloc_mode: mode,
        p_outputs: calc.alloc.filter((r) => r.q > 0).map((r) => ({ name: r.name, qty_kg: Number(r.q.toFixed(4)), market_price: n(r.price),
          sellable: !!r.sellable, role: r.role, product_id: r.product_id || null })),
        p_is_actual: actual, p_run_date: runDate, p_note: note,
      });
      toast(`${run.run_code} terposting · ${run.outputs.filter((o) => o.batch_code).length} batch output dibuat`);
      setBatchId(''); setNote(''); loadYields(); reload(['batches', 'movements', 'runs']);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  const pOpts = products.filter((p) => p.status === 'ACTIVE');
  return (
    <div className="space-y-4">
      <Card title="Mesin alokasi joint cost"
        subtitle="Biaya bahan + biaya proses dibagi ke setiap output memakai nilai jual relatif (NRV) atau berat fisik. Output yang tidak dijual / susut bernilai Rp0."
        actions={<div className="flex rounded-lg border border-line overflow-hidden text-[13px]">
          {[['NRV', 'Nilai jual (NRV)'], ['PHYSICAL', 'Berat fisik']].map(([v, l]) => (
            <button key={v} type="button" onClick={() => setMode(v)} className={cx('px-3 h-8', mode === v ? 'bg-brand text-white' : 'bg-white text-muted')}>{l}</button>))}
        </div>}>
        <div className="grid md:grid-cols-4 gap-3">
          <Field label="Jenis proses"><Select value={type} onChange={(e) => setType(e.target.value)}
            options={[{ value: 'SLAUGHTER', label: 'Potong kelinci hidup' }, { value: 'DEBONING', label: 'Deboning karkas' }]} /></Field>
          <Field label={`Batch input (${ROLE_LABEL[inputRole]})`} className="md:col-span-2">
            <Select value={batchId} onChange={(e) => setBatchId(e.target.value)} placeholder={candidates.length ? 'Pilih batch' : 'Tidak ada stok'}
              options={candidates.map((b) => ({ value: b.id, label: `${b.batch_code} · ${b.material_name} · sisa ${kg(b.qty_kg)} · ${idr(b.unit_cost)}/kg` }))} /></Field>
          <Field label="Tanggal proses"><Input type="date" value={runDate} onChange={(e) => setRunDate(e.target.value)} /></Field>
          <Field label="Berat input (kg)" hint={batch ? `Maks ${kg(batch.qty_kg)}` : undefined}><NumInput value={inKg} onChange={setInKg} min="0" /></Field>
          {type === 'SLAUGHTER' && <Field label="Jumlah ekor"><NumInput value={heads} onChange={setHeads} min="0" step="1" /></Field>}
          <Field label="Biaya lain (Rp)" hint="mis. tenaga harian, es, transport"><NumInput value={manual} onChange={setManual} min="0" /></Field>
          <Field label="Catatan"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        {costs.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {costs.map((c) => (
              <label key={c.id} className={cx('flex items-center gap-2 rounded-lg border px-3 py-1.5 cursor-pointer text-[12.5px]', costSel[c.id] ? 'border-brand bg-mint/50' : 'border-line')}>
                <input type="checkbox" className="accent-[#0B7A47]" checked={!!costSel[c.id]} onChange={(e) => setCostSel((s) => ({ ...s, [c.id]: e.target.checked }))} />
                {c.name} <span className="text-muted">{idr(c.amount)} {BASIS_LABEL[c.basis]}</span>
              </label>))}
          </div>
        )}
        {batch && calc.input > n(batch.qty_kg) + 1e-6 && <Note tone="error" className="mt-3">Berat input melebihi stok batch.</Note>}

        <div className="grid sm:grid-cols-4 gap-3 mt-4">
          <Mini l="Biaya bahan" v={idr(calc.material)} s={batch ? `${kg(calc.input)} × ${idr(batch.unit_cost)}` : ''} />
          <Mini l="Biaya proses" v={idr(calc.extra)} />
          <Mini l="Total joint cost" v={idr(calc.joint)} s={calc.input ? `${idr(calc.joint / calc.input)}/kg input` : ''} strong />
          <Mini l="Selisih massa" v={kg(calc.diff)} s={over ? 'Output melebihi input!' : 'Input − total output (susut)'} warn={over} />
        </div>
      </Card>

      <Card pad={false} title="Output & alokasi biaya"
        subtitle={stageYields.length ? 'Terisi dari Parameter Yield. Isi kolom "Berat aktual" dengan hasil timbang agar HPP akurat.' : 'Parameter yield untuk tahap ini belum diisi di Master Data. Tambahkan output manual di bawah.'}
        actions={<><Toggle checked={actual} onChange={setActual} label="Berat sudah hasil timbang aktual" />
          <Btn size="sm" variant="secondary" icon={Plus} onClick={() => setOuts((s) => [...s, { key: ++k, name: '', pct: 0, qty: '', price: 0, sellable: true, role: 'BYPRODUCT', product_id: '' }])}>Tambah output</Btn></>}>
        {outs.length === 0 ? <Empty text="Belum ada output." /> : (
          <TableWrap max="none"><table className="tbl">
            <thead><tr><th>Output</th><th className="r">Yield %</th><th className="r">Berat aktual (kg)</th><th className="r">Harga pasar/kg</th><th>Dijual</th><th>Jenis / SKU stok</th><th className="r">Porsi</th><th className="r">Biaya dialokasikan</th><th className="r">HPP/kg</th><th /></tr></thead>
            <tbody>{calc.alloc.map((r) => (
              <tr key={r.key}>
                <td><input className="inp inp-sm min-w-[120px]" value={r.name} maxLength={80} onChange={(e) => setOut(r.key, { name: e.target.value })} /></td>
                <td className="r num text-muted">{pct(r.pct, 1)}</td>
                <td className="r"><input className="inp inp-sm num text-right w-28" type="number" step="any" min="0" value={r.qty} placeholder={r.q.toFixed(2)} onChange={(e) => setOut(r.key, { qty: e.target.value })} /></td>
                <td className="r"><input className="inp inp-sm num text-right w-28" type="number" step="any" min="0" value={r.price} onChange={(e) => setOut(r.key, { price: e.target.value })} /></td>
                <td><input type="checkbox" className="h-4 w-4 accent-[#0B7A47]" checked={!!r.sellable} onChange={(e) => setOut(r.key, { sellable: e.target.checked })} /></td>
                <td><div className="flex gap-1">
                  <select className="inp inp-sm w-28" value={r.role} onChange={(e) => setOut(r.key, { role: e.target.value })}>{ROLES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                  <select className="inp inp-sm w-36" value={r.product_id} onChange={(e) => setOut(r.key, { product_id: e.target.value })}>
                    <option value="">Tanpa SKU</option>{pOpts.map((p) => <option key={p.id} value={p.id}>{p.sku}</option>)}</select></div></td>
                <td className="r num">{pct(r.share * 100)}</td>
                <td className="r num font-medium">{r.share > 0 ? idr(r.cost) : <span className="text-muted">Rp0</span>}</td>
                <td className="r num">{r.share > 0 ? idr(r.perKg) : '—'}</td>
                <td><Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => setOuts((s) => s.filter((o) => o.key !== r.key))} /></td>
              </tr>))}
            </tbody>
            <tfoot><tr className="font-medium"><td>Total</td><td /><td className="r num">{kg(calc.outKg)}</td><td colSpan={4} />
              <td className="r num">{idr(calc.alloc.reduce((s, r) => s + r.cost, 0))}</td><td colSpan={2} /></tr></tfoot>
          </table></TableWrap>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-line">
          <p className="text-[12.5px] text-muted max-w-xl">Posting akan mengurangi stok batch input dan membuat batch baru untuk setiap output yang dijual. {!actual && 'Batch hasil ditandai "yield estimasi" sampai berat aktual dipakai.'}</p>
          {canWrite ? <Btn icon={Factory} loading={busy} disabled={!ready} onClick={post}>Posting proses</Btn> : <Badge>Hanya lihat</Badge>}
        </div>
        {batch && calc.basisTotal <= 0 && <Note tone="warn" className="mx-5 mb-4">Isi harga pasar (NRV) atau berat untuk minimal satu output yang dijual.</Note>}
      </Card>
    </div>
  );
}

function Mini({ l, v, s, strong, warn }) {
  return (
    <div className={cx('rounded-lg border p-3', strong ? 'border-brand bg-mint/40' : warn ? 'border-danger/40 bg-[#FDEDEB]' : 'border-line bg-canvas')}>
      <div className="text-[12px] text-muted">{l}</div><div className={cx('font-bold num text-[16px] mt-0.5', warn && 'text-danger')}>{v}</div>
      {s && <div className={cx('text-[11.5px] mt-0.5', warn ? 'text-danger' : 'text-muted')}>{s}</div>}
    </div>
  );
}

function Riwayat() {
  const { runs } = useData();
  const [open, setOpen] = useState({});
  const TYPE = { SLAUGHTER: 'Potong', DEBONING: 'Deboning', REPROCESS: 'Reproses' };
  if (!runs.length) return <Card><Empty text="Produksi yang diposting akan tercatat di sini lengkap dengan bahan dan hasilnya." /></Card>;
  return (
    <Card pad={false} title="Riwayat produksi" subtitle="500 proses terakhir.">
      <TableWrap max="700px"><table className="tbl">
        <thead><tr><th /><th>Kode</th><th>Tanggal</th><th>Jenis</th><th>Alokasi</th><th className="r">Bahan</th><th className="r">Output</th><th className="r">Total biaya</th></tr></thead>
        <tbody>{runs.map((r) => {
          const inKg = (r.inputs || []).reduce((s, x) => s + n(x.qty_kg), 0), outKg = (r.outputs || []).reduce((s, x) => s + n(x.qty_kg), 0);
          return [
            <tr key={r.id} className="cursor-pointer" onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}>
              <td className="w-8">{open[r.id] ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
              <td className="font-medium">{r.run_code}</td><td>{date(r.run_date)}</td><td><Badge tone="blue">{TYPE[r.run_type]}</Badge></td>
              <td>{r.alloc_mode === 'NRV' ? 'NRV' : r.alloc_mode === 'PHYSICAL' ? 'Berat fisik' : '—'}</td>
              <td className="r num">{kg(inKg)}</td><td className="r num">{kg(outKg)}</td><td className="r num">{idr(r.total_cost)}</td>
            </tr>,
            open[r.id] && (
              <tr key={r.id + 'd'}><td /><td colSpan={7} className="bg-canvas">
                <div className="grid md:grid-cols-2 gap-4 text-[12.5px] py-1">
                  <div><div className="font-medium mb-1">Bahan</div>{(r.inputs || []).map((x, i) => <div key={i}>{x.batch_code} · {x.name || ''} {kg(x.qty_kg)} × {idr(x.unit_cost)}</div>)}
                    {(r.extra_costs || []).filter((x) => n(x.amount)).map((x, i) => <div key={i} className="text-muted">+ {x.name}: {idr(x.amount)}</div>)}</div>
                  <div><div className="font-medium mb-1">Output</div>{(r.outputs || []).map((x, i) => <div key={i}>{x.batch_code || '(tidak distok)'} · {x.name} {kg(x.qty_kg)}{x.unit_cost ? ` @ ${idr(x.unit_cost)}/kg` : ''}</div>)}</div>
                </div>{r.notes && <div className="text-muted text-[12px] mt-1">Catatan: {r.notes}</div>}
              </td></tr>),
          ];
        })}</tbody>
      </table></TableWrap>
    </Card>
  );
}
