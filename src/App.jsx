import { useCallback, useEffect, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { supabase, configured } from './lib/supabase';
import { DataProvider, useData } from './lib/store';
import { ToastProvider, Spinner, Btn, Note } from './components/ui';
import Login from './pages/Login';
import RabbitFresh from './RabbitFresh';
import Splash, { shouldShowSplash } from './components/Splash';

const IDLE_MS = 30 * 60 * 1000;

export default function App() {
  const [session, setSession] = useState(undefined);
  const [staff, setStaff] = useState(undefined);
  const [splash, setSplash] = useState(shouldShowSplash);
  const endSplash = useCallback(() => setSplash(false), []);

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
        <DataProvider staff={staff}><Main /></DataProvider>}
      {splash && <Splash onDone={endSplash} />}
    </ToastProvider>
  );
}

function Main() {
  const { loading } = useData();
  return loading ? <Spinner text="Memuat data…" /> : <RabbitFresh />;
}

function NoAccess({ email }) {
  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <div className="bg-white border border-line rounded-2xl p-8 max-w-md text-center">
        <div className="h-12 w-12 rounded-full bg-[#FCE8E6] text-danger flex items-center justify-center mx-auto mb-3"><ShieldAlert /></div>
        <h2 className="font-bold text-lg">Akun belum punya akses</h2>
        <p className="text-muted text-[13.5px] mt-2">Akun <b className="text-ink">{email}</b> berhasil masuk, tetapi belum terdaftar sebagai staf aktif. Minta admin menambahkan Anda di menu Pengguna & Audit.</p>
        <Btn className="mt-5" variant="secondary" icon={LogOut} onClick={() => supabase.auth.signOut()}>Keluar</Btn>
      </div>
    </div>
  );
}
