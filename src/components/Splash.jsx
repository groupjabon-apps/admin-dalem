import { useEffect, useState } from 'react';
import red from '../assets/brand/j-red.png';
import orange from '../assets/brand/j-orange.png';
import green from '../assets/brand/j-green.png';
import cyan from '../assets/brand/j-cyan.png';

// Layar pembuka: lapisan warna logo "J" berayun masuk satu per satu dan menyatu,
// lalu nama perusahaan terbuka per huruf dan garis 4 warna logo tergambar.
// Tampil sekali per sesi tab; klik / tekan tombol apa pun untuk melewati.
const KEY = 'jabon-splash-seen';
const NAME = 'JABON GROUP NUSANTARA';
const HOLD = 2750;   // mulai keluar
const EXIT = 700;    // durasi tirai keluar

export function shouldShowSplash() {
  try { return !sessionStorage.getItem(KEY); } catch { return false; }
}

export default function Splash({ onDone }) {
  const [leaving, setLeaving] = useState(false);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    try { sessionStorage.setItem(KEY, '1'); } catch { /* mode privat */ }
    const t = setTimeout(() => setLeaving(true), reduced ? 1100 : HOLD);
    const skip = () => setLeaving(true);
    window.addEventListener('keydown', skip);
    return () => { clearTimeout(t); window.removeEventListener('keydown', skip); };
  }, [reduced]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, reduced ? 300 : EXIT);
    return () => clearTimeout(t);
  }, [leaving, onDone, reduced]);

  return (
    <div className={`sp-root ${leaving ? 'sp-leave' : ''} ${reduced ? 'sp-reduced' : ''}`}
      onClick={() => setLeaving(true)} role="presentation" aria-hidden="true">
      <div className="sp-inner">
        <div className="sp-mark">
          <img src={red} alt="" className="sp-layer sp-red" draggable="false" />
          <img src={orange} alt="" className="sp-layer sp-orange" draggable="false" />
          <img src={green} alt="" className="sp-layer sp-green" draggable="false" />
          <img src={cyan} alt="" className="sp-layer sp-cyan" draggable="false" />
        </div>
        <div className="sp-name" aria-label={NAME}>
          {NAME.split('').map((ch, i) => (
            <span key={i} className="sp-ch-wrap">
              <span className="sp-ch" style={{ animationDelay: `${1350 + i * 22}ms` }}>{ch === ' ' ? ' ' : ch}</span>
            </span>
          ))}
        </div>
        <div className="sp-rule">
          <i style={{ background: '#C4262E', animationDelay: '1800ms' }} />
          <i style={{ background: '#E07A1F', animationDelay: '1880ms' }} />
          <i style={{ background: '#8DB600', animationDelay: '1960ms' }} />
          <i style={{ background: '#00E5EE', animationDelay: '2040ms' }} />
        </div>
        <div className="sp-sub">Rabbit Fresh&nbsp;&nbsp;·&nbsp;&nbsp;Admin Dalem</div>
      </div>
    </div>
  );
}
