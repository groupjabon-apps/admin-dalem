import { useEffect, useState } from 'react';
import { Plus, Trash2, Save } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData } from '../lib/store';
import { idr, n } from '../lib/format';
import { Card, Btn, Badge, Empty, Field, Input, NumInput, Modal, Note, Spinner, Toggle, useToast } from '../components/ui';
import { Textarea, useRows } from './shared';

export default function Pengaturan() {
  return (
    <div className="grid xl:grid-cols-2 gap-4 items-start">
      <Umum />
      <Zona />
    </div>
  );
}

function Umum() {
  const { canWrite } = useData();
  const toast = useToast();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from('public_settings').select('key,value').then(({ data }) => setS(Object.fromEntries((data || []).map((r) => [r.key, r.value || {}]))));
  }, []);
  if (!s) return <Card title="Pengaturan aplikasi"><Spinner /></Card>;
  const set = (k, f) => (v) => setS((x) => ({ ...x, [k]: { ...(x[k] || {}), [f]: v?.target ? v.target.value : v } }));
  const banks = s.payment?.banks || [];
  const setBank = (i, f, v) => set('payment', 'banks')(banks.map((b, j) => (j === i ? { ...b, [f]: v } : b)));
  const save = async () => {
    setBusy(true);
    const wa = String(s.contact?.whatsapp || '').replace(/\D/g, '').replace(/^0/, '62');
    const rows = [
      { key: 'contact', value: { ...s.contact, whatsapp: wa } },
      { key: 'payment', value: { ...s.payment, banks: banks.filter((b) => b.bank && b.number),
        gateway: { ...(s.payment?.gateway || {}), customer_fee: Math.min(50000, Math.max(0, Math.round(n(s.payment?.gateway?.customer_fee)))), max_amount: Math.max(0, Math.round(n(s.payment?.gateway?.max_amount))) } } },
      { key: 'features', value: { academy: s.features?.academy === true, partner: s.features?.partner === true } },
      { key: 'pickup', value: s.pickup || {} },
      { key: 'partner', value: { ...s.partner, sim_price_per_kg: n(s.partner?.sim_price_per_kg) } },
      { key: 'legal', value: s.legal || {} },
    ];
    const { error } = await supabase.from('public_settings').upsert(rows);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Pengaturan aplikasi disimpan');
  };
  return (
    <Card title="Pengaturan aplikasi customer" subtitle="Semua isian di sini TAMPIL ke publik. Jangan isi data rahasia."
      actions={canWrite && <Btn icon={Save} loading={busy} onClick={save}>Simpan</Btn>}>
      <div className="space-y-5">
        <section className="grid grid-cols-2 gap-3">
          <h4 className="col-span-2 font-medium">Kontak CS</h4>
          <Field label="WhatsApp CS" hint="Format 62812…"><Input value={s.contact?.whatsapp || ''} onChange={set('contact', 'whatsapp')} /></Field>
          <Field label="Email CS"><Input type="email" value={s.contact?.email || ''} onChange={set('contact', 'email')} /></Field>
          <Field label="Jam layanan" className="col-span-2"><Input value={s.contact?.hours || ''} onChange={set('contact', 'hours')} /></Field>
        </section>
        <section className="space-y-2">
          <h4 className="font-medium">Pembayaran</h4>
          {banks.map((b, i) => (
            <div key={i} className="grid grid-cols-[1fr_1.3fr_1.3fr_auto] gap-2">
              <Input placeholder="Bank" value={b.bank || ''} onChange={(e) => setBank(i, 'bank', e.target.value)} />
              <Input placeholder="No. rekening" value={b.number || ''} onChange={(e) => setBank(i, 'number', e.target.value)} />
              <Input placeholder="Atas nama" value={b.name || ''} onChange={(e) => setBank(i, 'name', e.target.value)} />
              <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus rekening" onClick={() => set('payment', 'banks')(banks.filter((_, j) => j !== i))} />
            </div>
          ))}
          <Btn size="sm" variant="secondary" icon={Plus} onClick={() => set('payment', 'banks')([...banks, { bank: '', number: '', name: '' }])}>Rekening</Btn>
          <div className="rounded-lg border border-line p-3 space-y-2">
            <Toggle checked={s.payment?.gateway?.enabled === true} onChange={(v) => set('payment', 'gateway')({ ...(s.payment?.gateway || {}), enabled: v })}
              label="Aktifkan Virtual Account otomatis (Midtrans)" />
            <div className="text-muted text-[12px]">Nyalakan hanya setelah Edge Function <b>pembayaran</b> & <b>pembayaran-notif</b> dipasang dan kunci server Midtrans diisi di Supabase → Edge Functions → Secrets. Kunci Midtrans <b>tidak pernah</b> diisi di sini.</div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Biaya layanan VA ditanggung pelanggan (Rp)" hint="0 = ditanggung toko. Maks Rp50.000. Muncul di checkout sebagai “Biaya layanan VA”.">
                <NumInput value={s.payment?.gateway?.customer_fee ?? 0} onChange={(v) => set('payment', 'gateway')({ ...(s.payment?.gateway || {}), customer_fee: v })} />
              </Field>
              <Field label="Batas total untuk VA (Rp)" hint="0 = tanpa batas. Pesanan di atas batas otomatis pakai transfer manual (cocok untuk partai besar).">
                <NumInput value={s.payment?.gateway?.max_amount ?? 0} onChange={(v) => set('payment', 'gateway')({ ...(s.payment?.gateway || {}), max_amount: v })} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-3 text-[13px]">
              {[['bca_va', 'BCA'], ['bni_va', 'BNI'], ['bri_va', 'BRI'], ['echannel', 'Mandiri'], ['permata_va', 'Permata'], ['cimb_va', 'CIMB Niaga'], ['other_va', 'Bank lain (ATM Bersama/Prima)']].map(([c, label]) => {
                const ch = s.payment?.gateway?.channels || ['bca_va', 'bni_va', 'bri_va', 'echannel', 'permata_va', 'other_va'];
                return (
                  <label key={c} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={ch.includes(c)} onChange={(e) => set('payment', 'gateway')({ ...(s.payment?.gateway || {}), channels: e.target.checked ? [...ch, c] : ch.filter((x) => x !== c) })} />{label}
                  </label>
                );
              })}
            </div>
          </div>
          <Field label="Catatan pembayaran"><Textarea className="min-h-[60px]" value={s.payment?.note || ''} onChange={set('payment', 'note')} /></Field>
        </section>
        <section className="space-y-2">
          <h4 className="font-medium">Ambil sendiri</h4>
          <Toggle checked={s.pickup?.enabled !== false} onChange={set('pickup', 'enabled')} label="Izinkan pelanggan mengambil sendiri" />
          <Field label="Alamat pengambilan"><Input value={s.pickup?.address || ''} onChange={set('pickup', 'address')} /></Field>
        </section>
        <section className="space-y-2">
          <h4 className="font-medium">Fitur aplikasi</h4>
          <div className="text-muted text-[12px]">Fitur yang belum dibuka tetap terlihat di aplikasi dengan label “Segera hadir”. Nyalakan kapan saja tanpa update aplikasi. Data tidak terhapus.</div>
          <Toggle checked={s.features?.academy === true} onChange={(v) => setS((x) => ({ ...x, features: { ...(x.features || {}), academy: v } }))} label="Buka Sekolah Kelinci (mati = menu tetap ada, tampil “Segera hadir”)" />
          <Toggle checked={s.features?.partner === true} onChange={(v) => setS((x) => ({ ...x, features: { ...(x.features || {}), partner: v } }))} label="Buka Kemitraan peternak (mati = tampil “Segera hadir”)" />
        </section>
        <section className="grid grid-cols-2 gap-3">
          <h4 className="col-span-2 font-medium">Kemitraan</h4>
          <Field label="Keterangan harga beli" className="col-span-2"><Textarea className="min-h-[60px]" value={s.partner?.buy_price_note || ''} onChange={set('partner', 'buy_price_note')} /></Field>
          <Field label="Harga simulasi per kg hidup" hint="0 = pengguna isi sendiri"><NumInput value={s.partner?.sim_price_per_kg ?? 0} onChange={set('partner', 'sim_price_per_kg')} /></Field>
        </section>
      </div>
    </Card>
  );
}

function Zona() {
  const { canWrite, isAdmin } = useData();
  const toast = useToast();
  const { rows, reload } = useRows((s) => s.from('shipping_zones').select('*').order('sort'));
  const [edit, setEdit] = useState(null);
  const del = async (z) => { if (!window.confirm(`Hapus zona ${z.name}?`)) return; const { error } = await supabase.from('shipping_zones').delete().eq('id', z.id); if (error) toast(errMsg(error), 'error'); reload(); };
  return (
    <Card pad={false} title="Zona & ongkir" subtitle="Kota pada alamat pelanggan harus cocok dengan daftar kota zona. Kosongkan daftar kota = berlaku untuk semua kota."
      actions={canWrite && <Btn icon={Plus} onClick={() => setEdit({})}>Zona</Btn>}>
      {!rows ? <Spinner /> : !rows.length ? <div className="p-4"><Note tone="warn">Belum ada zona: pelanggan hanya bisa memilih Ambil sendiri.</Note></div> : (
        <table className="tbl"><thead><tr><th>Zona</th><th>Kota</th><th className="r">Ongkir</th><th className="r">Gratis mulai</th><th /></tr></thead>
          <tbody>{rows.map((z) => <tr key={z.id}><td className="font-medium">{z.name}{!z.is_active && <Badge className="ml-1">Nonaktif</Badge>}<div className="text-[12px] text-muted">{z.eta_text}</div></td>
            <td className="text-[12.5px] max-w-[220px]">{z.cities?.length ? z.cities.join(', ') : 'Semua kota'}</td><td className="r num">{idr(z.fee)}</td>
            <td className="r num">{z.free_min_order != null ? idr(z.free_min_order) : '—'}</td>
            <td className="r whitespace-nowrap">{canWrite && <Btn size="sm" variant="ghost" onClick={() => setEdit(z)}>Ubah</Btn>}{isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => del(z)} />}</td></tr>)}</tbody></table>
      )}
      {edit && <ZonaForm z={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </Card>
  );
}

function ZonaForm({ z, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ name: '', fee: 0, free_min_order: '', eta_text: '', is_active: true, sort: 0, ...z, cities: (z.cities || []).join(', '), free_min_order: z.free_min_order ?? '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));
  const save = async () => {
    setBusy(true);
    const row = { name: f.name.trim(), cities: f.cities.split(',').map((c) => c.trim()).filter(Boolean).slice(0, 100), fee: n(f.fee),
      free_min_order: f.free_min_order === '' ? null : n(f.free_min_order), eta_text: f.eta_text.trim(), is_active: f.is_active, sort: Math.round(n(f.sort)) };
    const { error } = z.id ? await supabase.from('shipping_zones').update(row).eq('id', z.id) : await supabase.from('shipping_zones').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Zona disimpan'); onSaved();
  };
  return (
    <Modal open onClose={onClose} title={z.id ? 'Ubah zona' : 'Zona baru'} footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={!f.name.trim()}>Simpan</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nama zona"><Input maxLength={60} value={f.name} onChange={set('name')} /></Field>
        <Field label="Estimasi"><Input maxLength={60} value={f.eta_text} onChange={set('eta_text')} placeholder="1 hari" /></Field>
        <Field label="Daftar kota (pisahkan koma)" className="col-span-2"><Textarea className="min-h-[60px]" value={f.cities} onChange={set('cities')} placeholder="Bogor, Kota Bogor, Kabupaten Bogor" /></Field>
        <Field label="Ongkir (Rp)"><NumInput value={f.fee} onChange={set('fee')} /></Field>
        <Field label="Gratis ongkir mulai (Rp)" hint="Kosong = tidak ada"><NumInput value={f.free_min_order} onChange={set('free_min_order')} /></Field>
        <Field label="Urutan"><NumInput value={f.sort} onChange={set('sort')} /></Field>
        <div className="flex items-end"><Toggle checked={f.is_active} onChange={set('is_active')} label="Aktif" /></div>
      </div>
    </Modal>
  );
}
