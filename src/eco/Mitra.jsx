import { useMemo, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData } from '../lib/store';
import { date, fmtNum } from '../lib/format';
import { Card, Btn, Badge, Empty, Field, Modal, Select, Spinner, TableWrap, useToast } from '../components/ui';
import { Pill, Textarea, useRows, useSignedUrl, downloadCsv } from './shared';

const ST = { SUBMITTED: ['Baru', 'yellow'], SURVEY: ['Survei', 'blue'], APPROVED: ['Mitra aktif', 'green'], REJECTED: ['Ditolak', 'red'] };

export default function Mitra() {
  const { rows, reload } = useRows((s) => s.from('partner_applications').select('*').order('created_at', { ascending: false }));
  const [f, setF] = useState('SUBMITTED');
  const [open, setOpen] = useState(null);
  const counts = useMemo(() => Object.fromEntries(Object.keys(ST).map((k) => [k, (rows || []).filter((r) => r.status === k).length])), [rows]);
  const list = (rows || []).filter((r) => !f || r.status === f);
  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-4 gap-3">
        {Object.entries(ST).map(([k, [l]]) => (
          <button key={k} onClick={() => setF(k)} className={`text-left rounded-xl border p-4 bg-white ${f === k ? 'border-brand ring-2 ring-brand/15' : 'border-line'}`}>
            <div className="text-muted text-[12.5px]">{l}</div><div className="text-[22px] font-bold num">{counts[k] || 0}</div>
          </button>
        ))}
      </div>
      <Card pad={false} title="Pengajuan kemitraan" actions={<><Pill active={!f} onClick={() => setF('')}>Semua</Pill>
        <Btn variant="secondary" size="sm" onClick={() => downloadCsv('pengajuan-mitra.csv', (rows || []).map((r) => ({ nama: r.full_name, hp: r.phone, kota: r.city, kapasitas: r.farm_capacity, jenis: r.rabbit_types, status: ST[r.status][0], masuk: r.created_at })))}>CSV</Btn></>}>
        {!rows ? <Spinner /> : !list.length ? <Empty title="Tidak ada pengajuan" /> : (
          <TableWrap max="620px"><table className="tbl"><thead><tr><th>Nama</th><th>Kota</th><th className="r">Kapasitas</th><th>Jenis</th><th>Masuk</th><th>Status</th></tr></thead>
            <tbody>{list.map((r) => <tr key={r.id} className="cursor-pointer hover:bg-[#FFF7ED]" onClick={() => setOpen(r)}><td className="font-medium">{r.full_name}<div className="text-[12px] text-muted">{r.phone}</div></td>
              <td>{r.city}</td><td className="r num">{fmtNum(r.farm_capacity)} ekor</td><td>{r.rabbit_types}</td><td>{date(r.created_at)}</td><td><Badge tone={ST[r.status][1]}>{ST[r.status][0]}</Badge></td></tr>)}</tbody></table></TableWrap>
        )}
      </Card>
      {open && <Detail r={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    </div>
  );
}

function Foto({ path }) {
  const url = useSignedUrl('partner-photos', path);
  return url ? <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt="Foto kandang" className="h-28 w-28 object-cover rounded-lg border border-line" /></a> : <div className="h-28 w-28 rounded-lg bg-canvas" />;
}

function Detail({ r, onClose, onSaved }) {
  const { canWrite } = useData();
  const toast = useToast();
  const [st, setSt] = useState(r.status);
  const [note, setNote] = useState(r.admin_note || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('partner_applications').update({ status: st, admin_note: note.trim() }).eq('id', r.id);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Status pengajuan diperbarui'); onSaved();
  };
  const wa = (r.phone || '').replace(/\D/g, '').replace(/^0/, '62');
  return (
    <Modal open wide onClose={onClose} title={`Pengajuan · ${r.full_name}`} footer={canWrite && <Btn loading={busy} onClick={save}>Simpan</Btn>}>
      <div className="grid md:grid-cols-2 gap-5 text-[13px]">
        <div className="space-y-2">
          <div><b>{r.full_name}</b> · {r.phone}</div>
          <div>{r.address}{r.address ? ', ' : ''}{r.city}</div>
          <div>Kapasitas: <b>{fmtNum(r.farm_capacity)} ekor</b> · Jenis: {r.rabbit_types || '—'}</div>
          <div className="whitespace-pre-wrap text-muted">{r.experience || 'Tidak ada keterangan pengalaman.'}</div>
          {wa.length > 8 && <a className="inline-flex items-center gap-1 text-brand font-medium" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Halo ${r.full_name}, kami dari tim kemitraan Jabon.`)}`}><MessageCircle size={14} />Hubungi via WhatsApp</a>}
          <div className="flex flex-wrap gap-2 pt-2">{(r.photos || []).map((p) => <Foto key={p} path={p} />)}</div>
        </div>
        <div className="space-y-3">
          <Field label="Status"><Select value={st} disabled={!canWrite} onChange={(e) => setSt(e.target.value)} options={Object.entries(ST).map(([v, [l]]) => ({ value: v, label: l }))} /></Field>
          <Field label="Catatan untuk pemohon (tampil di aplikasi)"><Textarea maxLength={1000} disabled={!canWrite} value={note} onChange={(e) => setNote(e.target.value)} placeholder="contoh: Survei kandang Senin 10.00" /></Field>
        </div>
      </div>
    </Modal>
  );
}
