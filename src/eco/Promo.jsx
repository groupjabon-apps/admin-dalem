import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData } from '../lib/store';
import { idr, date, n } from '../lib/format';
import { Card, Btn, Badge, Empty, Field, Input, NumInput, Select, Modal, Spinner, TableWrap, Tabs, Toggle, useToast } from '../components/ui';
import { ImagesField, publicUrl, useRows } from './shared';

export default function Promo() {
  const [tab, setTab] = useState('voucher');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'voucher', label: 'Voucher' }, { value: 'banner', label: 'Banner beranda' }]} />
      {tab === 'voucher' ? <Voucher /> : <Banner />}
    </div>
  );
}

const toLocal = (v) => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const fromLocal = (v) => (v ? new Date(v).toISOString() : null);

function Voucher() {
  const { canWrite, isAdmin } = useData();
  const toast = useToast();
  const { rows, reload } = useRows((s) => s.from('vouchers').select('*').order('created_at', { ascending: false }));
  const [edit, setEdit] = useState(null);
  const del = async (v) => { if (!window.confirm(`Hapus voucher ${v.code}?`)) return; const { error } = await supabase.from('vouchers').delete().eq('id', v.id); if (error) toast(errMsg(error), 'error'); reload(); };
  const label = (v) => v.kind === 'PERCENT' ? `${n(v.value)}%${v.max_discount ? ` (maks ${idr(v.max_discount)})` : ''}` : v.kind === 'AMOUNT' ? idr(v.value) : `Ongkir s/d ${idr(v.value)}`;
  return (
    <Card pad={false} title="Voucher" subtitle="Kode diketik pelanggan saat checkout. Diskon dihitung & divalidasi di server."
      actions={canWrite && <Btn icon={Plus} onClick={() => setEdit({})}>Buat voucher</Btn>}>
      {!rows ? <Spinner /> : !rows.length ? <Empty title="Belum ada voucher" /> : (
        <TableWrap><table className="tbl"><thead><tr><th>Kode</th><th>Potongan</th><th className="r">Min. belanja</th><th>Periode</th><th className="r">Terpakai</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((v) => (
            <tr key={v.id}><td className="font-medium">{v.code}<div className="text-[12px] text-muted">{v.title}</div></td><td>{label(v)}</td><td className="r num">{idr(v.min_order)}</td>
              <td className="text-[12.5px]">{v.starts_at ? date(v.starts_at) : 'Sekarang'} – {v.ends_at ? date(v.ends_at) : 'tanpa batas'}</td>
              <td className="r num">{v.used}{v.quota != null ? ` / ${v.quota}` : ''}</td>
              <td>{v.is_active ? <Badge tone="green">Aktif</Badge> : <Badge>Nonaktif</Badge>}</td>
              <td className="r whitespace-nowrap">{canWrite && <Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setEdit(v)} />}
                {isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => del(v)} />}</td></tr>))}
          </tbody></table></TableWrap>
      )}
      {edit && <VoucherForm v={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </Card>
  );
}

function VoucherForm({ v, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ code: '', title: '', kind: 'PERCENT', value: 10, min_order: 0, max_discount: '', quota: '', per_user_limit: 1, is_active: true, ...v,
    starts_at: toLocal(v.starts_at), ends_at: toLocal(v.ends_at), max_discount: v.max_discount ?? '', quota: v.quota ?? '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x?.target ? x.target.value : x }));
  const save = async () => {
    setBusy(true);
    const row = { code: f.code.toUpperCase().replace(/[^A-Z0-9]/g, ''), title: f.title.trim(), kind: f.kind, value: n(f.value), min_order: n(f.min_order),
      max_discount: f.max_discount === '' ? null : n(f.max_discount), quota: f.quota === '' ? null : Math.round(n(f.quota)), per_user_limit: Math.max(1, Math.round(n(f.per_user_limit))),
      starts_at: fromLocal(f.starts_at), ends_at: fromLocal(f.ends_at), is_active: f.is_active };
    const { error } = v.id ? await supabase.from('vouchers').update(row).eq('id', v.id) : await supabase.from('vouchers').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Voucher disimpan'); onSaved();
  };
  return (
    <Modal open onClose={onClose} title={v.id ? 'Ubah voucher' : 'Buat voucher'} footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={f.code.length < 3}>Simpan</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kode (A-Z, 0-9)"><Input maxLength={20} value={f.code} onChange={(e) => set('code')(e.target.value.toUpperCase())} /></Field>
        <Field label="Judul internal"><Input maxLength={80} value={f.title} onChange={set('title')} /></Field>
        <Field label="Jenis"><Select value={f.kind} onChange={set('kind')} options={[{ value: 'PERCENT', label: 'Persen' }, { value: 'AMOUNT', label: 'Potongan Rupiah' }, { value: 'SHIPPING', label: 'Potongan ongkir' }]} /></Field>
        <Field label={f.kind === 'PERCENT' ? 'Persen (%)' : 'Nilai (Rp)'}><NumInput value={f.value} onChange={set('value')} /></Field>
        <Field label="Minimal belanja"><NumInput value={f.min_order} onChange={set('min_order')} /></Field>
        <Field label="Maks. potongan" hint="Kosong = tanpa batas"><NumInput value={f.max_discount} onChange={set('max_discount')} /></Field>
        <Field label="Kuota total" hint="Kosong = tanpa batas"><NumInput value={f.quota} onChange={set('quota')} /></Field>
        <Field label="Maks. per pelanggan"><NumInput value={f.per_user_limit} onChange={set('per_user_limit')} /></Field>
        <Field label="Mulai"><Input type="datetime-local" value={f.starts_at} onChange={set('starts_at')} /></Field>
        <Field label="Berakhir"><Input type="datetime-local" value={f.ends_at} onChange={set('ends_at')} /></Field>
        <Toggle checked={f.is_active} onChange={set('is_active')} label="Aktif" />
      </div>
    </Modal>
  );
}

function Banner() {
  const { canWrite, isAdmin } = useData();
  const toast = useToast();
  const { rows, reload } = useRows((s) => s.from('banners').select('*').order('sort'));
  const [edit, setEdit] = useState(null);
  const del = async (b) => { if (!window.confirm('Hapus banner ini?')) return; const { error } = await supabase.from('banners').delete().eq('id', b.id); if (error) toast(errMsg(error), 'error'); reload(); };
  return (
    <Card title="Banner beranda aplikasi" subtitle="Tampil berurutan di Beranda. Tautan harus halaman di dalam aplikasi, contoh /belanja atau /produk/karkas-09."
      actions={canWrite && <Btn icon={Plus} onClick={() => setEdit({})}>Tambah banner</Btn>}>
      {!rows ? <Spinner /> : !rows.length ? <Empty title="Belum ada banner" text="Tanpa banner, Beranda menampilkan kartu Jejak Kesegaran." /> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{rows.map((b) => (
          <div key={b.id} className="rounded-xl border border-line overflow-hidden">
            <div className="h-28 bg-brand relative">{b.image_path && <img src={publicUrl(b.image_path)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
              <div className="absolute inset-0 bg-black/25 p-3 flex flex-col justify-end text-white"><b>{b.title}</b><span className="text-[12px]">{b.subtitle}</span></div></div>
            <div className="flex items-center justify-between px-3 py-2 text-[12.5px]"><span>{b.is_active ? <Badge tone="green">Aktif</Badge> : <Badge>Nonaktif</Badge>} {b.link}</span>
              <span>{canWrite && <Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setEdit(b)} />}{isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => del(b)} />}</span></div>
          </div>))}
        </div>
      )}
      {edit && <BannerForm b={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </Card>
  );
}

function BannerForm({ b, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ title: '', subtitle: '', image_path: '', link: '', tone: 'orange', sort: 0, is_active: true, ...b, starts_at: toLocal(b.starts_at), ends_at: toLocal(b.ends_at) });
  const [busy, setBusy] = useState(false);
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x?.target ? x.target.value : x }));
  const save = async () => {
    setBusy(true);
    const row = { title: f.title.trim(), subtitle: f.subtitle.trim(), image_path: f.image_path || '', link: f.link.trim(), tone: f.tone, sort: Math.round(n(f.sort)),
      is_active: f.is_active, starts_at: fromLocal(f.starts_at), ends_at: fromLocal(f.ends_at) };
    const { error } = b.id ? await supabase.from('banners').update(row).eq('id', b.id) : await supabase.from('banners').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Banner disimpan'); onSaved();
  };
  return (
    <Modal open onClose={onClose} title={b.id ? 'Ubah banner' : 'Tambah banner'} footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={!f.title.trim()}>Simpan</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Judul" className="col-span-2"><Input maxLength={80} value={f.title} onChange={set('title')} /></Field>
        <Field label="Subjudul" className="col-span-2"><Input maxLength={140} value={f.subtitle} onChange={set('subtitle')} /></Field>
        <Field label="Tautan di aplikasi"><Input maxLength={100} value={f.link} onChange={set('link')} placeholder="/belanja" /></Field>
        <Field label="Warna"><Select value={f.tone} onChange={set('tone')} options={['orange', 'green', 'red', 'teal', 'cream'].map((v) => ({ value: v, label: v }))} /></Field>
        <Field label="Mulai tayang"><Input type="datetime-local" value={f.starts_at} onChange={set('starts_at')} /></Field>
        <Field label="Selesai tayang"><Input type="datetime-local" value={f.ends_at} onChange={set('ends_at')} /></Field>
        <Field label="Urutan"><NumInput value={f.sort} onChange={set('sort')} /></Field>
        <div className="flex items-end"><Toggle checked={f.is_active} onChange={set('is_active')} label="Aktif" /></div>
        <Field label="Gambar (opsional, rasio 2:1)" className="col-span-2"><ImagesField single value={f.image_path} onChange={set('image_path')} folder="banners" /></Field>
      </div>
    </Modal>
  );
}
