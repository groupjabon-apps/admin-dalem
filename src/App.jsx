import { useEffect, useState, lazy, Suspense } from 'react';
import {
  LayoutDashboard, Database, ShoppingCart, Boxes, Factory, Calculator, TrendingUp, FileSpreadsheet,
  Users, LogOut, Menu, X, RefreshCw, ShieldAlert,
} from 'lucide-react';
import { supabase, configured } from './lib/supabase';
import { DataProvider, useData } from './lib/store';
import { ToastProvider, Spinner, Btn, Note, cx } from './components/ui';
import Login from './pages/Login';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const MasterData = lazy(() => import('./pages/MasterData'));
const Pembelian = lazy(() => import('./pages/Pembelian'));
const Stok = lazy(() => import('./pages/Stok'));
const Produksi = lazy(() => import('./pages/Produksi'));
const KalkulatorHpp = lazy(() => import('./pages/KalkulatorHpp'));
const Penjualan = lazy(() => import('./pages/Penjualan'));
const Laporan = lazy(() => import('./pages/Laporan'));
const Pengguna = lazy(() => import('./pages/Pengguna'));

const NAV = [
  { id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard, el: Dashboard },
  { id: 'master', label: 'Master Data', icon: Database, el: MasterData },
  { id: 'pembelian', label: 'Pembelian', icon: ShoppingCart, el: Pembelian },
  { id: 'stok', label: 'Stok & Batch', icon: Boxes, el: Stok },
  { id: 'produksi', label: 'Produksi & Joint Cost', icon: Factory, el: Produksi },
  { id: 'hpp', label: 'Kalkulator HPP', icon: Calculator, el: KalkulatorHpp },
  { id: 'penjualan', label: 'Penjualan & Profit', icon: TrendingUp, el: Penjualan },
  { id: 'laporan', label: 'Laporan', icon: FileSpreadsheet, el: Laporan },
  { id: 'pengguna', label: 'Pengguna & Audit', icon: Users, el: Pengguna, admin: true },
];
const ROLE_NAME = { admin: 'Admin', operator: 'Operator', viewer: 'Viewer' };
const IDLE_MS = 30 * 60 * 1000;

const readHash = () => (window.location.hash.replace(/^#\/?/, '') || 'dashboard');

export default function App() {
  const [session, setSession] = useState(undefined);
  const [staff, setStaff] = useState(undefined);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user?.id;
  useEffect(() => {
    if (!uid) { setStaff(undefined); return; }
    let alive = true;
    supabase.from('staff').select('*').eq('user_id', uid).maybeSingle()
      .then(({ data }) => alive && setStaff(data && data.is_active ? data : null));
    return () => { alive = false; };
  }, [uid]);

  // Logout otomatis bila tidak ada aktivitas 30 menit
  useEffect(() => {
    if (!uid) return;
    let t;
    const bump = () => { clearTimeout(t); t = setTimeout(() => supabase.auth.signOut(), IDLE_MS); };
    const ev = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    ev.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    bump();
    return () => { clearTimeout(t); ev.forEach((e) => window.removeEventListener(e, bump)); };
  }, [uid]);

  if (!configured) return <div className="p-8 max-w-xl mx-auto"><Note tone="error">Aplikasi belum dikonfigurasi: VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY kosong saat build.</Note></div>;

  return (
    <ToastProvider>
      {session === undefined ? <Spinner /> :
        !session ? <Login /> :
        staff === undefined ? <Spinner text="Memeriksa akses…" /> :
        staff === null ? <NoAccess email={session.user.email} /> :
        <DataProvider staff={staff}><Shell /></DataProvider>}
    </ToastProvider>
  );
}

function NoAccess({ email }) {
  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <div className="bg-white border border-line rounded-xl p-8 max-w-md text-center">
        <div className="h-12 w-12 rounded-full bg-[#FCE8E6] text-danger flex items-center justify-center mx-auto mb-3"><ShieldAlert /></div>
        <h2 className="font-medium text-lg">Akun belum punya akses</h2>
        <p className="text-muted text-[13.5px] mt-2">Akun <b className="text-ink">{email}</b> berhasil masuk, tetapi belum terdaftar sebagai staf aktif. Minta admin menambahkan Anda di menu Pengguna.</p>
        <Btn className="mt-5" variant="secondary" icon={LogOut} onClick={() => supabase.auth.signOut()}>Keluar</Btn>
      </div>
    </div>
  );
}

function Shell() {
  const { staff, isAdmin, loading, error, reload } = useData();
  const [page, setPage] = useState(readHash);
  const [open, setOpen] = useState(false);
  const [spin, setSpin] = useState(false);

  useEffect(() => {
    const h = () => setPage(readHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const nav = NAV.filter((x) => !x.admin || isAdmin);
  const cur = nav.find((x) => x.id === page) || nav[0];
  const go = (id) => { window.location.hash = '/' + id; setOpen(false); window.scrollTo(0, 0); };
  const Page = cur.el;

  return (
    <div className="min-h-full flex">
      {open && <div className="fixed inset-0 bg-black/30 z-40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cx('fixed lg:sticky top-0 z-50 h-screen w-[248px] shrink-0 bg-white border-r border-line flex flex-col transition-transform no-print',
        open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0')}>
        <div className="h-16 flex items-center gap-3 px-5 border-b border-line">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-9 w-9" />
          <div className="leading-tight">
            <div className="font-bold text-[15px]">Rabbit Fresh</div>
            <div className="text-[11.5px] text-muted">Admin Dalem · Jabon Group</div>
          </div>
          <button className="ml-auto lg:hidden text-muted" onClick={() => setOpen(false)} aria-label="Tutup menu"><X size={18} /></button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {nav.map((it) => {
            const I = it.icon; const act = it.id === cur.id;
            return (
              <button key={it.id} onClick={() => go(it.id)}
                className={cx('w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] text-left transition-colors',
                  act ? 'bg-mint text-brand-dark font-medium' : 'text-[#3D4742] hover:bg-canvas')}>
                <I size={18} className={act ? 'text-brand' : 'text-[#7B8580]'} />{it.label}
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-line">
          <div className="px-2 pb-2">
            <div className="text-[13px] font-medium truncate">{staff.full_name || staff.email}</div>
            <div className="text-[11.5px] text-muted truncate">{ROLE_NAME[staff.role]} · {staff.email}</div>
          </div>
          <Btn variant="ghost" size="sm" icon={LogOut} className="w-full" onClick={() => supabase.auth.signOut()}>Keluar</Btn>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-line flex items-center gap-3 px-4 lg:px-6 no-print">
          <button className="lg:hidden text-ink" onClick={() => setOpen(true)} aria-label="Buka menu"><Menu size={20} /></button>
          <h1 className="font-medium text-[16px] truncate">{cur.label}</h1>
          <span className={cx('ml-1 hidden sm:inline-flex rounded-md px-2 py-0.5 text-[11.5px] font-medium',
            staff.role === 'admin' ? 'bg-mint text-brand-dark' : staff.role === 'operator' ? 'bg-[#E4EFF6] text-frozen' : 'bg-[#EEF1EF] text-muted')}>
            {ROLE_NAME[staff.role]}
          </span>
          <div className="ml-auto">
            <Btn variant="secondary" size="sm" icon={RefreshCw} loading={spin}
              onClick={async () => { setSpin(true); await reload(); setSpin(false); }}>Muat ulang</Btn>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6 print-full">
          {error && <Note tone="error" className="mb-4">{error}</Note>}
          {loading ? <Spinner /> : <Suspense fallback={<Spinner />}><Page go={go} /></Suspense>}
        </main>
      </div>
    </div>
  );
}
