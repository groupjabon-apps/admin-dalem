import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData } from '../lib/store';
import { idr, date, dateTime, n } from '../lib/format';
import { Card, Btn, Badge, Empty, Field, Input, NumInput, Select, Modal, Note, Spinner, TableWrap, Tabs, Toggle, useToast } from '../components/ui';
import { ImagesField, Textarea, slugify, useRows, downloadCsv } from './shared';

const LEVEL = [{ value: 'PEMULA', label: 'Pemula' }, { value: 'MENENGAH', label: 'Menengah' }, { value: 'MAHIR', label: 'Mahir' }];

export default function Akademi() {
  const [tab, setTab] = useState('modul');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'modul', label: 'Modul & materi' }, { value: 'kelas', label: 'Kelas & peserta' }, { value: 'sertifikat', label: 'Sertifikat' }]} />
      {tab === 'modul' ? <Modul /> : tab === 'kelas' ? <Kelas /> : <Sertifikat />}
    </div>
  );
}

// ---------------- Modul ----------------
function Modul() {
  const { canWrite, isAdmin } = useData();
  const toast = useToast();
  const { rows, reload } = useRows((s) => s.from('academy_modules').select('*, academy_lessons(count), academy_questions(count)').order('sort'));
  const [edit, setEdit] = useState(null);
  const [open, setOpen] = useState(null);
  if (open) return <ModulDetail m={open} onBack={() => { setOpen(null); reload(); }} />;
  const del = async (m) => { if (!window.confirm(`Hapus modul "${m.title}" beserta materi, soal, progres & sertifikatnya?`)) return; const { error } = await supabase.from('academy_modules').delete().eq('id', m.id); if (error) toast(errMsg(error), 'error'); reload(); };
  return (
    <Card pad={false} title="Modul Sekolah Kelinci" subtitle="Format materi: baris kosong = paragraf baru, '## ' = judul, '- ' = poin, '> ' = kotak tips."
      actions={canWrite && <Btn icon={Plus} onClick={() => setEdit({})}>Modul baru</Btn>}>
      {!rows ? <Spinner /> : !rows.length ? <Empty title="Belum ada modul" text="Buat modul pertama, isi materi, lalu buat soal kuis. Sertifikat terbit otomatis bila peserta lulus." /> : (
        <table className="tbl"><thead><tr><th>Modul</th><th>Level</th><th className="r">Materi</th><th className="r">Soal</th><th>Lulus ≥</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((m) => (
            <tr key={m.id} className="cursor-pointer hover:bg-[#FFF7ED]" onClick={() => setOpen(m)}>
              <td className="font-medium">{m.title}<div className="text-[12px] text-muted">/{m.slug} · {m.est_minutes} menit</div></td>
              <td>{LEVEL.find((l) => l.value === m.level)?.label}</td><td className="r">{m.academy_lessons?.[0]?.count ?? 0}</td><td className="r">{m.academy_questions?.[0]?.count ?? 0}</td>
              <td>{m.pass_score}</td><td>{m.is_published ? <Badge tone="green">Tayang</Badge> : <Badge>Draft</Badge>}</td>
              <td className="r whitespace-nowrap" onClick={(e) => e.stopPropagation()}>{canWrite && <Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setEdit(m)} />}
                {isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => del(m)} />}</td></tr>))}
          </tbody></table>
      )}
      {edit && <ModulForm m={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </Card>
  );
}

function ModulForm({ m, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ title: '', slug: '', summary: '', level: 'PEMULA', est_minutes: 20, pass_score: 70, sort: 0, cover_path: '', is_published: false, ...m });
  const [busy, setBusy] = useState(false);
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x?.target ? x.target.value : x }));
  const save = async () => {
    setBusy(true);
    const row = { title: f.title.trim(), slug: slugify(f.slug || f.title), summary: f.summary.trim(), level: f.level, est_minutes: Math.round(n(f.est_minutes)) || 1,
      pass_score: Math.min(100, Math.max(1, Math.round(n(f.pass_score)))), sort: Math.round(n(f.sort)), cover_path: f.cover_path || '', is_published: f.is_published };
    const { error } = m.id ? await supabase.from('academy_modules').update(row).eq('id', m.id) : await supabase.from('academy_modules').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Modul disimpan'); onSaved();
  };
  return (
    <Modal open onClose={onClose} title={m.id ? 'Ubah modul' : 'Modul baru'} footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={!f.title.trim()}>Simpan</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Judul" className="col-span-2"><Input maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value, slug: m.id ? f.slug : slugify(e.target.value) })} /></Field>
        <Field label="Ringkasan" className="col-span-2"><Textarea maxLength={600} value={f.summary} onChange={set('summary')} /></Field>
        <Field label="Level"><Select value={f.level} onChange={set('level')} options={LEVEL} /></Field>
        <Field label="Estimasi (menit)"><NumInput value={f.est_minutes} onChange={set('est_minutes')} /></Field>
        <Field label="Nilai lulus"><NumInput value={f.pass_score} onChange={set('pass_score')} /></Field>
        <Field label="Urutan"><NumInput value={f.sort} onChange={set('sort')} /></Field>
        <Field label="Sampul" className="col-span-2"><ImagesField single value={f.cover_path} onChange={set('cover_path')} folder="academy" /></Field>
        <Toggle checked={f.is_published} onChange={set('is_published')} label="Tayang di aplikasi" />
      </div>
    </Modal>
  );
}

function ModulDetail({ m, onBack }) {
  const { canWrite, isAdmin } = useData();
  const toast = useToast();
  const lessons = useRows((s) => s.from('academy_lessons').select('*').eq('module_id', m.id).order('sort'), [m.id]);
  const qs = useRows((s) => s.from('academy_questions').select('*').eq('module_id', m.id).order('sort').order('id'), [m.id]);
  const [lesson, setLesson] = useState(null);
  const [q, setQ] = useState(null);
  const delRow = (table, id, reload) => async () => { if (!window.confirm('Hapus?')) return; const { error } = await supabase.from(table).delete().eq('id', id); if (error) toast(errMsg(error), 'error'); reload(); };
  return (
    <div className="space-y-4">
      <Btn variant="secondary" icon={ArrowLeft} onClick={onBack}>Semua modul</Btn>
      <Card pad={false} title={`Materi · ${m.title}`} actions={canWrite && <Btn icon={Plus} onClick={() => setLesson({ sort: (lessons.rows?.length || 0) + 1 })}>Materi baru</Btn>}>
        {!lessons.rows ? <Spinner /> : !lessons.rows.length ? <Empty title="Belum ada materi" /> : (
          <table className="tbl"><thead><tr><th>#</th><th>Judul</th><th>Durasi</th><th>Video</th><th>Status</th><th /></tr></thead>
            <tbody>{lessons.rows.map((l) => <tr key={l.id}><td>{l.sort}</td><td className="font-medium">{l.title}</td><td>{l.est_minutes} mnt</td><td>{l.video_url ? 'Ada' : '—'}</td>
              <td>{l.is_published ? <Badge tone="green">Tayang</Badge> : <Badge>Draft</Badge>}</td>
              <td className="r whitespace-nowrap">{canWrite && <Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setLesson(l)} />}{isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={delRow('academy_lessons', l.id, lessons.reload)} />}</td></tr>)}</tbody></table>
        )}
      </Card>
      <Card pad={false} title="Soal kuis" subtitle="Kunci jawaban tidak pernah dikirim ke aplikasi; nilai dihitung di server."
        actions={canWrite && <Btn icon={Plus} onClick={() => setQ({ options: ['', '', '', ''], answer_index: 0, sort: (qs.rows?.length || 0) + 1 })}>Soal baru</Btn>}>
        {!qs.rows ? <Spinner /> : !qs.rows.length ? <Empty title="Belum ada soal" /> : (
          <table className="tbl"><thead><tr><th>#</th><th>Pertanyaan</th><th>Jawaban benar</th><th /></tr></thead>
            <tbody>{qs.rows.map((x) => <tr key={x.id}><td>{x.sort}</td><td>{x.question}</td><td><Badge tone="green">{x.options?.[x.answer_index]}</Badge></td>
              <td className="r whitespace-nowrap">{canWrite && <Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setQ(x)} />}{isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={delRow('academy_questions', x.id, qs.reload)} />}</td></tr>)}</tbody></table>
        )}
      </Card>
      {lesson && <LessonForm l={lesson} moduleId={m.id} onClose={() => setLesson(null)} onSaved={() => { setLesson(null); lessons.reload(); }} />}
      {q && <QuestionForm q={q} moduleId={m.id} onClose={() => setQ(null)} onSaved={() => { setQ(null); qs.reload(); }} />}
    </div>
  );
}

function LessonForm({ l, moduleId, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ title: '', body: '', video_url: '', est_minutes: 5, sort: 1, is_published: true, ...l });
  const [busy, setBusy] = useState(false);
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x?.target ? x.target.value : x }));
  const save = async () => {
    if (f.video_url && !/^https:\/\//.test(f.video_url)) return toast('Tautan video harus diawali https://', 'error');
    setBusy(true);
    const row = { module_id: moduleId, title: f.title.trim(), body: f.body, video_url: f.video_url.trim(), est_minutes: Math.round(n(f.est_minutes)) || 1, sort: Math.round(n(f.sort)), is_published: f.is_published };
    const { error } = l.id ? await supabase.from('academy_lessons').update(row).eq('id', l.id) : await supabase.from('academy_lessons').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Materi disimpan'); onSaved();
  };
  return (
    <Modal open wide onClose={onClose} title={l.id ? 'Ubah materi' : 'Materi baru'} footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={!f.title.trim()}>Simpan</Btn></>}>
      <div className="grid grid-cols-4 gap-3">
        <Field label="Judul" className="col-span-2"><Input maxLength={160} value={f.title} onChange={set('title')} /></Field>
        <Field label="Durasi (mnt)"><NumInput value={f.est_minutes} onChange={set('est_minutes')} /></Field>
        <Field label="Urutan"><NumInput value={f.sort} onChange={set('sort')} /></Field>
        <Field label="Isi materi" className="col-span-4"><Textarea className="min-h-[260px] font-mono text-[13px]" maxLength={30000} value={f.body} onChange={set('body')} /></Field>
        <Field label="Tautan video (YouTube, opsional)" className="col-span-3"><Input value={f.video_url} onChange={set('video_url')} placeholder="https://youtu.be/…" /></Field>
        <div className="flex items-end"><Toggle checked={f.is_published} onChange={set('is_published')} label="Tayang" /></div>
      </div>
    </Modal>
  );
}

function QuestionForm({ q, moduleId, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ question: '', explanation: '', ...q, options: [...(q.options || [])] });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const opts = f.options.map((o) => String(o).trim()).filter(Boolean);
    if (opts.length < 2) return toast('Minimal 2 pilihan jawaban', 'error');
    const correct = String(f.options[f.answer_index] || '').trim();
    const ai = opts.indexOf(correct);
    if (ai < 0) return toast('Pilih jawaban benar yang terisi', 'error');
    setBusy(true);
    const row = { module_id: moduleId, question: f.question.trim(), options: opts, answer_index: ai, explanation: (f.explanation || '').trim(), sort: Math.round(n(f.sort)) };
    const { error } = q.id ? await supabase.from('academy_questions').update(row).eq('id', q.id) : await supabase.from('academy_questions').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Soal disimpan'); onSaved();
  };
  return (
    <Modal open onClose={onClose} title={q.id ? 'Ubah soal' : 'Soal baru'} footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={f.question.trim().length < 3}>Simpan</Btn></>}>
      <div className="space-y-3">
        <Field label="Pertanyaan"><Textarea className="min-h-[60px]" maxLength={500} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></Field>
        {f.options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="radio" name="ans" className="accent-[#EA580C]" checked={f.answer_index === i} onChange={() => setF({ ...f, answer_index: i })} aria-label={`Jawaban benar ${i + 1}`} />
            <Input maxLength={200} value={o} placeholder={`Pilihan ${String.fromCharCode(65 + i)}`} onChange={(e) => { const x = [...f.options]; x[i] = e.target.value; setF({ ...f, options: x }); }} />
          </div>
        ))}
        {f.options.length < 6 && <Btn size="sm" variant="ghost" icon={Plus} onClick={() => setF({ ...f, options: [...f.options, ''] })}>Pilihan</Btn>}
        <Field label="Urutan"><NumInput value={f.sort} onChange={(v) => setF({ ...f, sort: v })} /></Field>
      </div>
    </Modal>
  );
}

// ---------------- Kelas ----------------
function Kelas() {
  const { canWrite, isAdmin } = useData();
  const toast = useToast();
  const { rows, reload } = useRows((s) => s.from('academy_events').select('*, event_registrations(count)').order('starts_at', { ascending: false }));
  const [edit, setEdit] = useState(null);
  const [peserta, setPeserta] = useState(null);
  const del = async (e) => { if (!window.confirm(`Hapus kelas "${e.title}"?`)) return; const { error } = await supabase.from('academy_events').delete().eq('id', e.id); if (error) toast(errMsg(error), 'error'); reload(); };
  return (
    <Card pad={false} title="Kelas tatap muka & online" actions={canWrite && <Btn icon={Plus} onClick={() => setEdit({})}>Kelas baru</Btn>}>
      {!rows ? <Spinner /> : !rows.length ? <Empty title="Belum ada kelas" /> : (
        <table className="tbl"><thead><tr><th>Kelas</th><th>Waktu</th><th>Tempat</th><th className="r">Peserta</th><th className="r">Biaya</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((e) => (
            <tr key={e.id}><td className="font-medium">{e.title}</td><td className="whitespace-nowrap">{dateTime(e.starts_at)}</td><td>{e.mode === 'ONLINE' ? 'Online' : e.location}</td>
              <td className="r"><button className="text-brand font-medium" onClick={() => setPeserta(e)}>{e.event_registrations?.[0]?.count ?? 0} / {e.quota}</button></td>
              <td className="r num">{Number(e.price) ? idr(e.price) : 'Gratis'}</td><td>{e.is_published ? <Badge tone="green">Tayang</Badge> : <Badge>Draft</Badge>}</td>
              <td className="r whitespace-nowrap">{canWrite && <Btn size="icon" variant="ghost" icon={Pencil} aria-label="Ubah" onClick={() => setEdit(e)} />}{isAdmin && <Btn size="icon" variant="ghost" icon={Trash2} aria-label="Hapus" onClick={() => del(e)} />}</td></tr>))}
          </tbody></table>
      )}
      {edit && <KelasForm e={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {peserta && <Peserta e={peserta} onClose={() => { setPeserta(null); reload(); }} />}
    </Card>
  );
}

function KelasForm({ e, onClose, onSaved }) {
  const toast = useToast();
  const toLocal = (v) => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
  const [f, setF] = useState({ title: '', description: '', location: '', mode: 'OFFLINE', quota: 20, price: 0, cover_path: '', is_published: false, ...e, starts_at: toLocal(e.starts_at) });
  const [busy, setBusy] = useState(false);
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x?.target ? x.target.value : x }));
  const save = async () => {
    if (!f.starts_at) return toast('Isi waktu mulai', 'error');
    setBusy(true);
    const row = { title: f.title.trim(), description: f.description, location: f.location.trim(), mode: f.mode, quota: Math.max(1, Math.round(n(f.quota))), price: n(f.price),
      cover_path: f.cover_path || '', is_published: f.is_published, starts_at: new Date(f.starts_at).toISOString() };
    const { error } = e.id ? await supabase.from('academy_events').update(row).eq('id', e.id) : await supabase.from('academy_events').insert(row);
    setBusy(false);
    if (error) return toast(errMsg(error), 'error');
    toast('Kelas disimpan'); onSaved();
  };
  return (
    <Modal open wide onClose={onClose} title={e.id ? 'Ubah kelas' : 'Kelas baru'} footer={<><Btn variant="secondary" onClick={onClose}>Batal</Btn><Btn loading={busy} onClick={save} disabled={!f.title.trim()}>Simpan</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Judul" className="col-span-2"><Input maxLength={120} value={f.title} onChange={set('title')} /></Field>
        <Field label="Waktu mulai"><Input type="datetime-local" value={f.starts_at} onChange={set('starts_at')} /></Field>
        <Field label="Mode"><Select value={f.mode} onChange={set('mode')} options={[{ value: 'OFFLINE', label: 'Tatap muka' }, { value: 'ONLINE', label: 'Online' }]} /></Field>
        <Field label="Lokasi / keterangan" className="col-span-2"><Input maxLength={200} value={f.location} onChange={set('location')} /></Field>
        <Field label="Kuota"><NumInput value={f.quota} onChange={set('quota')} /></Field>
        <Field label="Biaya (Rp, 0 = gratis)"><NumInput value={f.price} onChange={set('price')} /></Field>
        <Field label="Deskripsi" className="col-span-2"><Textarea className="min-h-[140px]" maxLength={4000} value={f.description} onChange={set('description')} /></Field>
        <Field label="Sampul" className="col-span-2"><ImagesField single value={f.cover_path} onChange={set('cover_path')} folder="events" /></Field>
        <Toggle checked={f.is_published} onChange={set('is_published')} label="Tayang di aplikasi" />
      </div>
    </Modal>
  );
}

function Peserta({ e, onClose }) {
  const { canWrite } = useData();
  const toast = useToast();
  const { rows, reload } = useRows((s) => s.from('event_registrations').select('*').eq('event_id', e.id).order('created_at'), [e.id]);
  const [cari, setCari] = useState('');
  const hadir = async (r) => { const { error } = await supabase.from('event_registrations').update({ status: 'ATTENDED' }).eq('id', r.id); if (error) toast(errMsg(error), 'error'); reload(); };
  const list = (rows || []).filter((r) => !cari || (r.ticket_code + r.holder_name).toLowerCase().includes(cari.toLowerCase()));
  return (
    <Modal open wide onClose={onClose} title={`Peserta · ${e.title}`}
      footer={<Btn variant="secondary" onClick={() => downloadCsv('peserta.csv', (rows || []).map((r) => ({ tiket: r.ticket_code, nama: r.holder_name, hp: r.phone, status: r.status, daftar: r.created_at })))}>Unduh CSV</Btn>}>
      <Input className="mb-3" placeholder="Cari kode tiket / nama (untuk registrasi ulang)" value={cari} onChange={(x) => setCari(x.target.value)} />
      {!rows ? <Spinner /> : !list.length ? <Empty title="Belum ada peserta" /> : (
        <TableWrap><table className="tbl"><thead><tr><th>Tiket</th><th>Nama</th><th>HP</th><th>Status</th><th /></tr></thead>
          <tbody>{list.map((r) => <tr key={r.id}><td className="font-medium">{r.ticket_code}</td><td>{r.holder_name}</td><td>{r.phone}</td>
            <td><Badge tone={r.status === 'ATTENDED' ? 'green' : r.status === 'CANCELLED' ? 'red' : 'blue'}>{{ REGISTERED: 'Terdaftar', ATTENDED: 'Hadir', CANCELLED: 'Batal' }[r.status]}</Badge></td>
            <td className="r">{canWrite && r.status === 'REGISTERED' && <Btn size="sm" variant="soft" icon={CheckCircle2} onClick={() => hadir(r)}>Hadir</Btn>}</td></tr>)}</tbody></table></TableWrap>
      )}
    </Modal>
  );
}

function Sertifikat() {
  const { rows } = useRows((s) => s.from('certificates').select('*, academy_modules(title)').order('issued_at', { ascending: false }).limit(1000));
  const [cari, setCari] = useState('');
  const list = (rows || []).filter((c) => !cari || (c.code + c.holder_name).toLowerCase().includes(cari.toLowerCase()));
  return (
    <Card pad={false} title="Sertifikat terbit" subtitle="Diterbitkan otomatis oleh server saat peserta menyelesaikan materi & lulus kuis."
      actions={<Input className="w-64" placeholder="Cari kode / nama" value={cari} onChange={(e) => setCari(e.target.value)} />}>
      {!rows ? <Spinner /> : !list.length ? <Empty title="Belum ada sertifikat" /> : (
        <TableWrap max="640px"><table className="tbl"><thead><tr><th>Kode</th><th>Nama</th><th>Modul</th><th className="r">Nilai</th><th>Terbit</th></tr></thead>
          <tbody>{list.map((c) => <tr key={c.id}><td className="font-medium">{c.code}</td><td>{c.holder_name}</td><td>{c.academy_modules?.title}</td><td className="r">{c.score}</td><td>{date(c.issued_at)}</td></tr>)}</tbody></table></TableWrap>
      )}
    </Card>
  );
}
