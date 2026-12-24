import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, PackageCheck, Truck, Store, XCircle, RefreshCw, Download, Search, MessageCircle } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { useData, rpc } from '../lib/store';
import { idr, dateTime, date, fmtNum } from '../lib/format';
import { Card, Btn, Badge, Empty, Field, Input, Modal, Note, Spinner, TableWrap, useToast } from '../components/ui';
import { ORDER_STATUS, Pill, Textarea, downloadCsv, useRows, useSignedUrl } from './shared';

const FILTERS = [
  ['butuh', 'Perlu tindakan', ['WAITING_VERIFICATION', 'PAID', 'PROCESSING']],
  ['bayar', 'Menunggu bayar', ['PENDING_PAYMENT']],
  ['kirim', 'Dikirim / siap ambil', ['SHIPPED', 'READY_PICKUP']],
  ['selesai', 'Selesai', ['COMPLETED']],
  ['batal', 'Batal', ['CANCELLED']],
  ['semua', 'Semua', null],
];

export default function Pesanan() {
  const toast = useToast();
  const [filter, setFilter] = useState('butuh');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const { rows, error, reload } = useRows(async (s) => {
    await s.rpc('expire_unpaid_orders'); // batalkan otomatis yang lewat 24 jam
    return s.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(1000);
  });

  // pesanan baru / perubahan status secara realtime
  useEffect(() => {
    const ch = supabase.channel('admin-orders')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (p) => { toast(`Pesanan baru ${p.new.order_no} · ${idr(p.new.total)}`, 'info'); reload(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, () => reload())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [reload]); // eslint-disable-line

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k, , st]) => [k, st ? (rows || []).filter((o) => st.includes(o.status)).length : 0])), [rows]);
  const list = useMemo(() => {
    const st = FILTERS.find((f) => f[0] === filter)[2];
    const t = q.trim().toLowerCase();
    return (rows || []).filter((o) => (!st || st.includes(o.status)) &&
      (!t || [o.order_no, o.customer_name, o.customer_phone, o.address?.city].join(' ').toLowerCase().includes(t)));
  }, [rows, filter, q]);

  const exportCsv = () => downloadCsv(`pesanan-app-${new Date().toISOString().slice(0, 10)}.csv`, list.map((o) => ({
    no: o.order_no, tanggal: o.created_at, status: ORDER_STATUS[o.status]?.[0], pelanggan: o.customer_name, hp: o.customer_phone,
    metode: o.method === 'PICKUP' ? 'Ambil' : 'Antar', kota: o.address?.city || '', subtotal: o.subtotal, ongkir: o.shipping_fee, diskon: o.discount, biaya_layanan: o.service_fee || 0, total: o.total,
    item: (o.order_items || []).map((i) => `${i.title} ${fmtNum(i.qty)} ${i.unit}`).join('; '),
  })));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, l]) => <Pill key={k} active={filter === k} onClick={() => setFilter(k)} count={['butuh'].includes(k) ? counts[k] : 0}>{l}</Pill>)}
        <div className="ml-auto flex gap-2">
          <div className="relative"><Search size={15} className="absolute left-2.5 top-2.5 text-muted" />
            <Input className="pl-8 w-56" placeholder="No. pesanan / nama / kota" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Btn variant="secondary" icon={RefreshCw} onClick={reload}>Muat ulang</Btn>
          <Btn variant="secondary" icon={Download} onClick={exportCsv} disabled={!list.length}>CSV</Btn>
        </div>
      </div>
      {error && <Note tone="error">{error}</Note>}
      <Card pad={false}>
        {!rows ? <Spinner /> : !list.length ? <Empty title="Tidak ada pesanan di filter ini" /> : (
          <TableWrap max="640px"><table className="tbl">
            <thead><tr><th>No. pesanan</th><th>Waktu</th><th>Pelanggan</th><th>Isi</th><th>Kirim</th><th className="r">Total</th><th>Status</th></tr></thead>
            <tbody>{list.map((o) => (
              <tr key={o.id} className="cursor-pointer hover:bg-[#FFF7ED]" onClick={() => setOpen(o)}>
                <td className="font-medium">{o.order_no}</td>
                <td className="whitespace-nowrap">{dateTime(o.created_at)}</td>
                <td>{o.customer_name}<div className="text-[12px] text-muted">{o.customer_phone}</div></td>
                <td className="max-w-[260px] truncate">{(o.order_items || []).map((i) => `${i.title} (${fmtNum(i.qty)} ${i.unit})`).join(', ')}</td>
                <td>{o.method === 'PICKUP' ? 'Ambil sendiri' : o.address?.city || 'Antar'}{o.schedule_date && <div className="text-[12px] text-muted">{date(o.schedule_date)}</div>}</td>
                <td className="r num font-medium">{idr(o.total)}</td>
                <td><Badge tone={ORDER_STATUS[o.status]?.[1]}>{ORDER_STATUS[o.status]?.[0]}</Badge></td>
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Card>
      {open && <Detail order={open} onClose={() => setOpen(null)} onChanged={(o) => { setOpen((x) => ({ ...x, ...o })); reload(); }} />}
    </div>
  );
}

function Detail({ order: o, onClose, onChanged }) {
  const { canWrite, reload: reloadCore } = useData();
  const toast = useToast();
  const proof = useSignedUrl('payment-proofs', o.payment_proof_path);
  const [busy, setBusy] = useState('');
  const [reason, setReason] = useState('');
  const [ship, setShip] = useState({ courier: o.courier || '', tracking: o.tracking_no || '' });
  const [events, setEvents] = useState([]);
  const [intents, setIntents] = useState([]);
  useEffect(() => { if (o.payment_method === 'VA') supabase.from('payment_intents').select('ref,status,payment_type,va_info,amount,needs_refund,updated_at').eq('order_id', o.id).order('created_at').then(({ data }) => setIntents(data || [])); }, [o.id, o.status, o.payment_method]);
  useEffect(() => { supabase.from('order_events').select('*').eq('order_id', o.id).order('created_at').then(({ data }) => setEvents(data || [])); }, [o.id, o.status]);

  const act = (key, fn, msg) => async () => {
    setBusy(key);
    try { const r = await fn(); toast(msg); onChanged(Array.isArray(r) ? r[0] : r); if (key === 'fulfill' || key === 'cancel') reloadCore(['batches', 'sales', 'movements']); }
    catch (e) { toast(e.message || errMsg(e), 'error'); } finally { setBusy(''); }
  };
  const wa = (o.customer_phone || '').replace(/\D/g, '').replace(/^0/, '62');
  const st = o.status;

  return (
    <Modal open wide onClose={onClose} title={`${o.order_no} · ${ORDER_STATUS[st]?.[0]}`}
      footer={canWrite && st !== 'CANCELLED' && st !== 'COMPLETED' && <>
        {['PENDING_PAYMENT', 'WAITING_VERIFICATION'].includes(st) && <Btn icon={CheckCircle2} loading={busy === 'verify'}
          onClick={act('verify', () => rpc('admin_verify_payment', { p_order: o.id, p_approve: true, p_note: '' }), 'Pembayaran diverifikasi')}>Verifikasi bayar</Btn>}
        {st === 'PAID' && <Btn icon={PackageCheck} loading={busy === 'fulfill'}
          onClick={act('fulfill', () => rpc('admin_fulfill_order', { p_order: o.id }), 'Stok dipotong (FIFO) & tercatat di Sales')}>Proses & potong stok</Btn>}
        {st === 'PROCESSING' && o.method === 'PICKUP' && <Btn icon={Store} loading={busy === 'ready'}
          onClick={act('ready', () => rpc('admin_update_order', { p_order: o.id, p_status: 'READY_PICKUP', p_courier: '', p_tracking: '', p_note: '' }), 'Ditandai siap diambil')}>Siap diambil</Btn>}
        {st === 'PROCESSING' && o.method === 'DELIVERY' && <Btn icon={Truck} loading={busy === 'ship'}
          onClick={act('ship', () => rpc('admin_update_order', { p_order: o.id, p_status: 'SHIPPED', p_courier: ship.courier, p_tracking: ship.tracking, p_note: '' }), 'Ditandai dikirim')}>Tandai dikirim</Btn>}
        {['SHIPPED', 'READY_PICKUP'].includes(st) && <Btn icon={CheckCircle2} loading={busy === 'done'}
          onClick={act('done', () => rpc('admin_update_order', { p_order: o.id, p_status: 'COMPLETED', p_courier: '', p_tracking: '', p_note: '' }), 'Pesanan selesai')}>Selesai</Btn>}
      </>}>
      <div className="grid md:grid-cols-2 gap-5">
        <div className="space-y-3">
          <div className="rounded-lg border border-line p-3 text-[13px] space-y-1">
            <div className="font-medium">{o.customer_name} · {o.customer_phone}</div>
            {o.method === 'PICKUP' ? <div>Ambil sendiri</div> : <div className="text-muted">{o.address?.line}, {o.address?.district} {o.address?.city} {o.address?.postal_code}{o.address?.notes ? ` · ${o.address.notes}` : ''}</div>}
            {o.schedule_date && <div>Jadwal: <b>{date(o.schedule_date)}</b></div>}
            {o.note && <div>Catatan: {o.note}</div>}
            {wa.length > 8 && <a className="inline-flex items-center gap-1 text-brand font-medium" target="_blank" rel="noopener noreferrer"
              href={`https://wa.me/${wa}?text=${encodeURIComponent(`Halo ${o.customer_name}, kami dari Jabon terkait pesanan ${o.order_no}.`)}`}><MessageCircle size={14} />WhatsApp pelanggan</a>}
          </div>
          <table className="tbl"><tbody>
            {(o.order_items || []).map((i) => <tr key={i.id}><td>{i.title}{i.is_preorder && <Badge tone="yellow" className="ml-1">PO</Badge>}</td><td className="r num">{fmtNum(i.qty)} {i.unit}</td><td className="r num">{idr(i.line_total)}</td></tr>)}
            <tr><td colSpan={2} className="text-muted">Subtotal</td><td className="r num">{idr(o.subtotal)}</td></tr>
            <tr><td colSpan={2} className="text-muted">Ongkir</td><td className="r num">{idr(o.shipping_fee)}</td></tr>
            {Number(o.service_fee) > 0 && <tr><td colSpan={2} className="text-muted">Biaya layanan VA</td><td className="r num">{idr(o.service_fee)}</td></tr>}
            {Number(o.discount) > 0 && <tr><td colSpan={2} className="text-muted">Voucher {o.voucher_code}</td><td className="r num">−{idr(o.discount)}</td></tr>}
            <tr><td colSpan={2} className="font-medium">Total ({o.payment_method === 'VA' ? 'Virtual Account' : 'Transfer manual'})</td><td className="r num font-bold">{idr(o.total)}</td></tr>
          </tbody></table>
          {st === 'PROCESSING' && o.method === 'DELIVERY' && canWrite && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Kurir"><Input value={ship.courier} maxLength={60} onChange={(e) => setShip({ ...ship, courier: e.target.value })} placeholder="Kurir internal / JNE / Grab" /></Field>
              <Field label="No. resi (opsional)"><Input value={ship.tracking} maxLength={60} onChange={(e) => setShip({ ...ship, tracking: e.target.value })} /></Field>
            </div>
          )}
          {st === 'PAID' && <Note>“Proses & potong stok” mengambil batch tertua (FIFO), membuat invoice di <b>Sales & Profitability</b> dengan HPP batch, dan mencatat mutasi stok.</Note>}
        </div>
        <div className="space-y-3">
          {o.payment_method === 'VA' && (
            <div>
              <div className="text-[12.5px] font-medium mb-1">Virtual Account (Midtrans) · otomatis</div>
              {intents.length ? <ul className="text-[12.5px] space-y-1">{intents.map((i) => (
                <li key={i.ref} className={i.needs_refund ? 'text-red-700 font-medium' : ''}>
                  {i.ref} · {String(i.va_info?.bank || i.payment_type || '-').toUpperCase()} · {i.status}{i.needs_refund ? ' · PERLU REFUND / CEK MANUAL di dashboard Midtrans' : ''}
                </li>))}</ul> : <div className="text-muted text-[13px]">Pelanggan belum membuka halaman bayar.</div>}
              <div className="text-muted text-[12px] mt-1">Lunas ditandai otomatis oleh server setelah dikonfirmasi Midtrans. Tidak perlu verifikasi manual.</div>
            </div>
          )}
          <div>
            <div className="text-[12.5px] font-medium mb-1">Bukti bayar</div>
            {proof ? <a href={proof} target="_blank" rel="noopener noreferrer"><img src={proof} alt="Bukti bayar" className="max-h-72 rounded-lg border border-line" /></a>
              : <div className="text-muted text-[13px]">{o.payment_proof_path ? 'Memuat…' : 'Belum diunggah'}</div>}
          </div>
          <div>
            <div className="text-[12.5px] font-medium mb-1">Riwayat</div>
            <ul className="text-[12.5px] space-y-1">{events.map((e) => <li key={e.id}><span className="text-muted">{dateTime(e.created_at)}</span> · {ORDER_STATUS[e.status]?.[0] || e.status}{e.note ? ` — ${e.note}` : ''}</li>)}</ul>
          </div>
          {canWrite && !['CANCELLED', 'COMPLETED'].includes(st) && (
            <div className="rounded-lg border border-danger/30 p-3 space-y-2">
              <Field label={st === 'WAITING_VERIFICATION' ? 'Alasan tolak bukti / batal' : 'Alasan pembatalan'}><Textarea className="min-h-[60px]" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-2">
                {st === 'WAITING_VERIFICATION' && <Btn size="sm" variant="secondary" disabled={reason.trim().length < 3} loading={busy === 'reject'}
                  onClick={act('reject', () => rpc('admin_verify_payment', { p_order: o.id, p_approve: false, p_note: reason }), 'Bukti ditolak, pelanggan diminta upload ulang')}>Tolak bukti</Btn>}
                <Btn size="sm" variant="danger" icon={XCircle} disabled={reason.trim().length < 3} loading={busy === 'cancel'}
                  onClick={act('cancel', () => rpc('admin_cancel_order', { p_order: o.id, p_reason: reason }), o.fulfilled_at ? 'Dibatalkan, penjualan di-VOID & stok kembali' : 'Pesanan dibatalkan')}>Batalkan pesanan</Btn>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
