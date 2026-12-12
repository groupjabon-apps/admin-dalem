import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useData } from '../lib/store';
import { idr, n, BASIS_LABEL, STAGE_LABEL, ROLE_LABEL } from '../lib/format';
import { Card, Tabs, Badge, Note, Field, NumInput, Select, Toggle } from '../components/ui';
import CrudTable from '../components/CrudTable';

const UOM = ['kg', 'pack', 'ekor', 'pcs'].map((v) => ({ value: v, label: v }));
const ROLES = ['CARCASS', 'MEAT', 'ORGAN', 'FAT', 'BONE', 'BYPRODUCT', 'PROCESSED', 'OTHER'].map((v) => ({ value: v, label: ROLE_LABEL[v] }));
const RCAT = [{ value: 'PEDAGING', label: 'Pedaging' }, { value: 'LOKAL', label: 'Lokal' }, { value: 'HYBRID', label: 'Hybrid' }];
const BASIS = Object.entries(BASIS_LABEL).map(([value, label]) => ({ value, label }));

export default function MasterData() {
  const [tab, setTab] = useState('produk');
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'produk', label: 'Produk / SKU' }, { value: 'kategori', label: 'Kategori' },
        { value: 'trading', label: 'Harga Beli Trading' }, { value: 'tier', label: 'Tier Kelinci Hidup' },
        { value: 'biaya', label: 'Biaya Proses & Overhead' }, { value: 'yield', label: 'Parameter Yield' },
      ]} />
      {tab === 'produk' && <Produk />}
      {tab === 'kategori' && <Kategori />}
      {tab === 'trading' && <Trading />}
      {tab === 'tier' && <Tier />}
      {tab === 'biaya' && <Biaya />}
      {tab === 'yield' && <Yield />}
    </div>
  );
}

function Produk() {
  const { products, categories } = useData();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [arch, setArch] = useState(false);
  const catOpts = categories.map((c) => ({ value: c.id, label: c.name }));
  const rows = useMemo(() => products.filter((p) =>
    (arch || p.status === 'ACTIVE') && (!cat || String(p.category_id) === cat) &&
    (!q || `${p.sku} ${p.name}`.toLowerCase().includes(q.toLowerCase()))), [products, q, cat, arch]);
  return (
    <Card pad={false} title={`Produk / SKU (${products.filter((p) => p.status === 'ACTIVE').length} aktif)`}
      subtitle="Harga jual standar, status pre-order, dan arsip. Kode SKU huruf besar, angka, dan tanda minus (mis. RF-KRK-0910)."
      actions={<>
        <div className="relative"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input className="inp inp-sm pl-8 w-48" placeholder="Cari SKU / nama" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="inp inp-sm w-40" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Semua kategori</option>{catOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <Toggle checked={arch} onChange={setArch} label="Tampilkan arsip" />
      </>}>
      <CrudTable table="products" reloadKey="products" rows={rows} addLabel="Tambah SKU"
        defaults={{ uom: 'kg', status: 'ACTIVE', track_inventory: true }}
        validate={(p) => !/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(p.sku) ? 'Kode SKU hanya huruf besar, angka, dan "-" (2–40 karakter).' : null}
        columns={[
          { key: 'sku', label: 'SKU', required: true, upper: true, width: 140, maxLength: 40, render: (r) => <span className="font-medium">{r.sku}</span> },
          { key: 'name', label: 'Nama produk', required: true },
          { key: 'category_id', label: 'Kategori', type: 'select', options: catOpts, width: 150 },
          { key: 'uom', label: 'Satuan', type: 'select', options: UOM, required: true, width: 90 },
          { key: 'selling_price', label: 'Harga jual / satuan', type: 'money', width: 150 },
          { key: 'is_preorder', label: 'Pre-order', type: 'bool', width: 90 },
          { key: 'status', label: 'Status', type: 'select', required: true, width: 110,
            options: [{ value: 'ACTIVE', label: 'Aktif' }, { value: 'ARCHIVED', label: 'Arsip' }],
            render: (r) => r.status === 'ACTIVE' ? <Badge tone="green">Aktif</Badge> : <Badge>Arsip</Badge> },
          { key: 'processing_req', label: 'Kebutuhan proses', placeholder: 'mis. giling, vakum' },
        ]} allowDelete={false} />
      <p className="text-[12px] text-muted px-5 pb-4 pt-2">Produk tidak dihapus agar riwayat transaksi tetap utuh. Ubah status ke "Arsip" bila tidak dijual lagi.</p>
    </Card>
  );
}

function Kategori() {
  const { categories } = useData();
  return (
    <Card pad={false} title="Kategori produk" subtitle="Pengelompokan SKU untuk filter dan laporan.">
      <CrudTable table="categories" reloadKey="categories" rows={categories}
        columns={[{ key: 'name', label: 'Nama kategori', required: true, maxLength: 60 }, { key: 'sort', label: 'Urutan', type: 'number', width: 120 }]} />
    </Card>
  );
}

function Trading() {
  const { tradingPrices, products } = useData();
  const pOpts = products.filter((p) => p.status === 'ACTIVE').map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }));
  return (
    <Card pad={false} title="Harga beli trading (referensi)"
      subtitle="Harga acuan pembelian produk jadi dari pemasok. Mengubah harga di sini tidak mengubah transaksi yang sudah tercatat.">
      <CrudTable table="trading_prices" reloadKey="tradingPrices" rows={tradingPrices} defaults={{ role: 'CARCASS', is_active: true }}
        columns={[
          { key: 'code', label: 'Kode', required: true, upper: true, width: 140, maxLength: 40 },
          { key: 'product_name', label: 'Nama barang', required: true },
          { key: 'role', label: 'Jenis bahan', type: 'select', options: ROLES, required: true, width: 130 },
          { key: 'product_id', label: 'Masuk stok sebagai SKU', type: 'select', options: pOpts, width: 220 },
          { key: 'price_per_kg', label: 'Harga / kg', type: 'money', required: true, width: 140 },
          { key: 'is_active', label: 'Aktif', type: 'bool', width: 70 },
        ]} />
    </Card>
  );
}

function Tier() {
  const { rabbitTiers } = useData();
  const [cat, setCat] = useState('PEDAGING');
  const [w, setW] = useState('');
  const match = w === '' ? null : rabbitTiers.find((t) => t.category === cat && n(w) >= n(t.min_kg) && n(w) <= n(t.max_kg));
  return (
    <div className="grid xl:grid-cols-[1fr_320px] gap-4">
      <Card pad={false} title="Tier harga kelinci hidup" subtitle="Harga beli per kg berdasarkan kategori dan rentang bobot per ekor. Rentang dalam satu kategori tidak boleh tumpang tindih.">
        <CrudTable table="rabbit_tiers" reloadKey="rabbitTiers" rows={rabbitTiers} defaults={{ category: 'PEDAGING' }}
          validate={(p) => n(p.max_kg) < n(p.min_kg) ? 'Bobot maksimum harus ≥ bobot minimum.' : null}
          columns={[
            { key: 'category', label: 'Kategori', type: 'select', options: RCAT, required: true, width: 130 },
            { key: 'min_kg', label: 'Bobot min (kg)', type: 'number', required: true, width: 130 },
            { key: 'max_kg', label: 'Bobot maks (kg)', type: 'number', required: true, width: 130 },
            { key: 'label', label: 'Label', placeholder: 'mis. 1,9–2,3 kg' },
            { key: 'price_per_kg', label: 'Harga / kg hidup', type: 'money', required: true, width: 150 },
          ]} />
      </Card>
      <Card title="Cek tier bobot" subtitle="Pastikan bobot kelinci masuk tier sebelum mencatat pembelian.">
        <div className="space-y-3">
          <Field label="Kategori"><Select value={cat} onChange={(e) => setCat(e.target.value)} options={RCAT} /></Field>
          <Field label="Bobot rata-rata per ekor (kg)"><NumInput value={w} onChange={setW} placeholder="mis. 2,1" /></Field>
          {w !== '' && (match
            ? <Note tone="ok">Masuk tier <b>{match.label || `${match.min_kg}–${match.max_kg} kg`}</b> · {idr(match.price_per_kg)}/kg</Note>
            : <Note tone="warn">Bobot {w} kg tidak masuk tier mana pun di kategori ini. Pembelian akan ditolak sampai tier dilengkapi.</Note>)}
        </div>
      </Card>
    </div>
  );
}

function Biaya() {
  const { directCosts, overheads, totalOverhead } = useData();
  return (
    <div className="grid xl:grid-cols-2 gap-4">
      <Card pad={false} title="Biaya langsung proses" subtitle="Kemasan, giling, label, ongkos potong, dll. Dipakai sebagai usulan biaya di modul produksi.">
        <CrudTable table="direct_costs" reloadKey="directCosts" rows={directCosts} defaults={{ basis: 'PER_KG_OUTPUT', is_active: true }}
          columns={[
            { key: 'name', label: 'Nama biaya', required: true },
            { key: 'amount', label: 'Nilai', type: 'money', required: true, width: 120 },
            { key: 'basis', label: 'Dasar', type: 'select', options: BASIS, required: true, width: 130 },
            { key: 'note', label: 'Catatan' },
            { key: 'is_active', label: 'Aktif', type: 'bool', width: 60 },
          ]} />
      </Card>
      <Card pad={false} title="Overhead tetap bulanan" subtitle={`Total aktif: ${idr(totalOverhead)} / bulan. Dipakai di laporan laba operasional.`}>
        <CrudTable table="overhead_costs" reloadKey="overheads" rows={overheads} defaults={{ is_active: true }}
          columns={[
            { key: 'name', label: 'Nama biaya', required: true },
            { key: 'amount', label: 'Nilai / bulan', type: 'money', required: true, width: 150 },
            { key: 'is_active', label: 'Aktif', type: 'bool', width: 60 },
          ]} />
      </Card>
    </div>
  );
}

function Yield() {
  const { yields, products } = useData();
  const pOpts = products.filter((p) => p.status === 'ACTIVE').map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}` }));
  return (
    <div className="space-y-4">
      <Note>Yield dipakai untuk mengisi otomatis hasil potong & deboning. Saat posting produksi, angka tetap bisa diganti dengan hasil timbang aktual. Tandai "Aktual" bila persentase sudah terverifikasi.</Note>
      {Object.entries(STAGE_LABEL).map(([stage, label]) => {
        const rows = yields.filter((y) => y.stage === stage);
        const sum = rows.reduce((s, y) => s + n(y.pct), 0);
        return (
          <Card key={stage} pad={false} title={label}
            actions={rows.length > 0 && <Badge tone={Math.abs(sum - 100) < 0.01 ? 'green' : 'yellow'}>Total {sum.toLocaleString('id-ID')}%{Math.abs(sum - 100) >= 0.01 && ' (seharusnya 100%)'}</Badge>}>
            <CrudTable table="yield_params" reloadKey="yields" rows={rows}
              defaults={{ stage, is_sellable: true, output_role: 'BYPRODUCT' }}
              transform={(p) => ({ ...p, stage })}
              columns={[
                { key: 'name', label: 'Output', required: true, maxLength: 80 },
                { key: 'pct', label: 'Yield %', type: 'pct', required: true, width: 100 },
                { key: 'output_role', label: 'Jenis', type: 'select', options: ROLES, required: true, width: 120 },
                { key: 'est_market_price', label: 'Harga pasar est./kg', type: 'money', width: 150 },
                { key: 'is_sellable', label: 'Dijual', type: 'bool', width: 70 },
                { key: 'product_id', label: 'Masuk stok sebagai SKU', type: 'select', options: pOpts, width: 210 },
                { key: 'is_actual', label: 'Aktual', type: 'bool', width: 70 },
                { key: 'sort', label: 'Urut', type: 'number', width: 70 },
              ]} />
          </Card>
        );
      })}
    </div>
  );
}
