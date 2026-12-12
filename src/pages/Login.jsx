import { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { supabase, errMsg } from '../lib/supabase';
import { Btn, Note } from '../components/ui';
import logoMark from '../assets/brand/logo-mark.png';

export default function Login() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [fails, setFails] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);

  const submit = async (e) => {
    e.preventDefault();
    if (Date.now() < lockUntil) return setErr(`Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((lockUntil - Date.now()) / 1000)} detik.`);
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
    setBusy(false);
    if (error) {
      const f = fails + 1; setFails(f);
      if (f >= 5) { setLockUntil(Date.now() + 60_000 * Math.min(f - 4, 5)); }
      setErr(errMsg(error));
      setPw('');
    }
  };

  return (
    <div className="min-h-full grid lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden lg:flex flex-col justify-between bg-brand-dark text-white p-12 relative overflow-hidden">
        <div className="flex items-center gap-3">
          <span className="h-11 w-11 rounded-xl bg-white p-1.5 shadow-sm"><img src={logoMark} alt="" className="h-full w-full object-contain" /></span>
          <div><div className="font-bold text-lg">Rabbit Fresh</div><div className="text-white/70 text-[13px]">PT Jabon Group Nusantara</div></div>
        </div>
        <div className="max-w-md">
          <h2 className="text-[30px] font-bold leading-tight">Costing & profitabilitas, dari kelinci hidup sampai faktur.</h2>
          <p className="text-white/75 mt-4 text-[14.5px] leading-relaxed">Catat pembelian, alokasi joint cost hasil potong, reproses raw mix, stok per batch, dan laba kotor per SKU, semuanya di satu tempat.</p>
          <div className="grid grid-cols-3 gap-3 mt-8 text-[12.5px]">
            {['Batch terlacak', 'HPP otomatis', 'Audit log'].map((t) => (
              <div key={t} className="rounded-lg bg-white/10 px-3 py-2.5">{t}</div>
            ))}
          </div>
        </div>
        <div className="text-white/50 text-[12px]">Sistem internal. Akses hanya untuk staf terdaftar.</div>
        <div className="absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-white/5" />
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-[380px]">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <img src={logoMark} alt="" className="h-10 w-10 object-contain" />
            <div><div className="font-bold">Rabbit Fresh</div><div className="text-muted text-[12.5px]">Admin Dalem</div></div>
          </div>
          <h1 className="text-[22px] font-bold">Masuk ke Admin</h1>
          <p className="text-muted mt-1 mb-6">Gunakan akun yang diberikan oleh admin.</p>
          {err && <Note tone="error" className="mb-4">{err}</Note>}
          <label className="block mb-3">
            <span className="block text-[12.5px] font-medium mb-1">Email</span>
            <div className="relative">
              <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="inp pl-9 h-11" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </label>
          <label className="block mb-5">
            <span className="block text-[12.5px] font-medium mb-1">Kata sandi</span>
            <div className="relative">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="inp pl-9 pr-10 h-11" type={show ? 'text' : 'password'} autoComplete="current-password" required
                value={pw} onChange={(e) => setPw(e.target.value)} />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted"
                aria-label={show ? 'Sembunyikan' : 'Tampilkan'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </div>
          </label>
          <Btn type="submit" loading={busy} className="w-full justify-center h-11">Masuk</Btn>
          <p className="flex items-center gap-1.5 text-[12px] text-muted mt-5"><ShieldCheck size={14} className="text-brand" />
            Lupa kata sandi? Hubungi admin untuk direset. Sesi keluar otomatis setelah 30 menit tidak aktif.</p>
        </form>
      </div>
    </div>
  );
}
