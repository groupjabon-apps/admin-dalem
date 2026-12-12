import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, Info, Inbox, Loader2 } from 'lucide-react';

const cx = (...a) => a.filter(Boolean).join(' ');
export { cx };

/* ---------- Toast ---------- */
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, type = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setItems((s) => [...s, { id, msg, type }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), type === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 max-w-sm no-print">
        {items.map((t) => (
          <div key={t.id} role="status"
            className={cx('flex items-start gap-2 rounded-xl px-4 py-3 shadow-lg text-[13px] text-white',
              t.type === 'error' ? 'bg-danger' : t.type === 'info' ? 'bg-frozen' : 'bg-brand-dark')}>
            {t.type === 'error' ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" />}
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Layout bits ---------- */
export function Card({ title, subtitle, actions, children, className, pad = true }) {
  return (
    <section className={cx('bg-white rounded-xl border border-line', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-line/70">
          <div>
            <h3 className="font-medium text-[15px]">{title}</h3>
            {subtitle && <p className="text-muted text-[12.5px] mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

export function Btn({ variant = 'primary', size = 'md', icon: Icon, loading, className, children, ...p }) {
  const v = {
    primary: 'bg-brand text-white hover:bg-brand-dark disabled:bg-brand/50',
    secondary: 'bg-white text-ink border border-[#D5DBD7] hover:bg-canvas disabled:text-muted',
    soft: 'bg-mint text-brand-dark hover:bg-[#d8ecdf]',
    danger: 'bg-white text-danger border border-danger/40 hover:bg-danger/5',
    ghost: 'text-muted hover:bg-canvas hover:text-ink',
  }[variant];
  const s = size === 'sm' ? 'h-8 px-3 text-[13px] gap-1.5' : size === 'icon' ? 'h-8 w-8 justify-center' : 'h-[38px] px-4 gap-2';
  return (
    <button type="button" {...p} disabled={p.disabled || loading}
      className={cx('inline-flex items-center rounded-lg font-medium transition-colors disabled:cursor-not-allowed whitespace-nowrap', v, s, className)}>
      {loading ? <Loader2 size={15} className="animate-spin" /> : Icon && <Icon size={size === 'sm' || size === 'icon' ? 15 : 16} />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children, className }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-[12.5px] font-medium text-[#3D4742] mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11.5px] text-muted mt-1">{hint}</span>}
    </label>
  );
}

export const Input = ({ className, ...p }) => <input {...p} className={cx('inp', className)} />;
export function NumInput({ value, onChange, className, ...p }) {
  return <input type="number" inputMode="decimal" step="any" {...p} value={value ?? ''}
    onChange={(e) => onChange(e.target.value)} className={cx('inp num', className)} />;
}
export function Select({ options, placeholder, className, ...p }) {
  return (
    <select {...p} className={cx('inp', className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  );
}

export function Badge({ tone = 'gray', children, className }) {
  const t = {
    gray: 'bg-[#EEF1EF] text-[#4A554F]', green: 'bg-mint text-brand-dark', yellow: 'bg-[#FDF1D9] text-[#8A5A00]',
    blue: 'bg-[#E4EFF6] text-frozen', red: 'bg-[#FCE8E6] text-danger',
  }[tone];
  return <span className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap', t, className)}>{children}</span>;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line mb-4 no-print">
      {tabs.map((t) => (
        <button key={t.value} type="button" onClick={() => onChange(t.value)}
          className={cx('px-3.5 py-2.5 text-[13.5px] whitespace-nowrap border-b-2 -mb-px transition-colors',
            value === t.value ? 'border-brand text-brand font-medium' : 'border-transparent text-muted hover:text-ink')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title = 'Belum ada data', text, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4">
      <div className="h-11 w-11 rounded-full bg-mint text-brand flex items-center justify-center mb-3"><Icon size={20} /></div>
      <p className="font-medium">{title}</p>
      {text && <p className="text-muted text-[13px] mt-1 max-w-md">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, tone, icon: Icon }) {
  return (
    <div className="bg-white rounded-xl border border-line p-4">
      <div className="flex items-center justify-between text-muted text-[12.5px]">
        <span>{label}</span>{Icon && <Icon size={16} className="text-brand" />}
      </div>
      <div className={cx('text-[22px] font-bold mt-1.5 num tracking-tight', tone === 'red' && 'text-danger', tone === 'green' && 'text-brand')}>{value}</div>
      {sub && <div className="text-[12px] text-muted mt-0.5">{sub}</div>}
    </div>
  );
}

export function Note({ tone = 'info', children, className }) {
  const t = { info: 'bg-[#EEF5FA] text-[#1F4F6B] border-[#CFE2EE]', warn: 'bg-[#FFF6E5] text-[#7A4F00] border-[#F6DFAE]',
    error: 'bg-[#FDEDEB] text-[#9A2A21] border-[#F5C9C4]', ok: 'bg-mint text-brand-dark border-[#CBE6D5]' }[tone];
  const I = tone === 'warn' || tone === 'error' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info;
  return (
    <div className={cx('flex gap-2 rounded-lg border px-3 py-2.5 text-[13px]', t, className)}>
      <I size={16} className="shrink-0 mt-0.5" /><div>{children}</div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" className={cx('bg-white rounded-xl shadow-xl w-full mt-[8vh]', wide ? 'max-w-3xl' : 'max-w-lg')}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 className="font-medium text-[15px]">{title}</h3>
          <Btn variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Tutup" />
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-line bg-[#FAFBFA] rounded-b-xl">{footer}</div>}
      </div>
    </div>
  );
}

export function TableWrap({ children, max = '520px' }) {
  return <div className="overflow-auto" style={{ maxHeight: max }}>{children}</div>;
}

export function Spinner({ text = 'Memuat…' }) {
  return <div className="flex items-center justify-center gap-2 text-muted py-16"><Loader2 className="animate-spin" size={18} />{text}</div>;
}

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <label className={cx('inline-flex items-center gap-2 select-none', disabled ? 'opacity-60' : 'cursor-pointer')}>
      <input type="checkbox" className="h-4 w-4 accent-[#0B7A47]" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-[13px]">{label}</span>
    </label>
  );
}
