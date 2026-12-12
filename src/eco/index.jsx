// Modul "Aplikasi Jabon" — terpisah dari halaman costing yang sudah ada.
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ShoppingBag, Store, TicketPercent, GraduationCap, Handshake, UserRound, ChartNoAxesCombined, Settings2 } from 'lucide-react';
import { Note } from '../components/ui';
import Pesanan from './Pesanan';
import Katalog from './Katalog';
import Promo from './Promo';
import Akademi from './Akademi';
import Mitra from './Mitra';
import Pelanggan from './Pelanggan';
import Analitik from './Analitik';
import Pengaturan from './Pengaturan';

const GROUP = 'Aplikasi Jabon';
export const ECO_NAV = [
  { id: 'app-orders', label: 'Pesanan App', icon: ShoppingBag, group: GROUP, page: Pesanan },
  { id: 'app-catalog', label: 'Katalog App', icon: Store, group: GROUP, page: Katalog },
  { id: 'app-promo', label: 'Promo & Banner', icon: TicketPercent, group: GROUP, page: Promo },
  { id: 'app-academy', label: 'Sekolah Kelinci', icon: GraduationCap, group: GROUP, page: Akademi },
  { id: 'app-partners', label: 'Kemitraan', icon: Handshake, group: GROUP, page: Mitra },
  { id: 'app-customers', label: 'Pelanggan', icon: UserRound, group: GROUP, page: Pelanggan },
  { id: 'app-analytics', label: 'Analitik App', icon: ChartNoAxesCombined, group: GROUP, page: Analitik },
  { id: 'app-settings', label: 'Pengaturan App', icon: Settings2, group: GROUP, page: Pengaturan },
];

export function EcoPage({ id }) {
  const item = ECO_NAV.find((x) => x.id === id);
  if (!item) return null;
  const Page = item.page;
  return (
    <div>
      <EcoGuard><Page /></EcoGuard>
    </div>
  );
}

// Jika SQL 05 belum dijalankan, tampilkan petunjuk alih-alih error mentah.
function EcoGuard({ children }) {
  const [ok, setOk] = useState(null);
  useEffect(() => {
    supabase.from('public_settings').select('key', { head: true, count: 'exact' }).then(({ error }) => setOk(!error));
  }, []);
  if (ok === null) return null;
  if (!ok) return <Note tone="warn">Modul aplikasi belum aktif. Jalankan file <b>05_ekosistem_app.sql</b> di Supabase SQL Editor terlebih dahulu.</Note>;
  return children;
}
