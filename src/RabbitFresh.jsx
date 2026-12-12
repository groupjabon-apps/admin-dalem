import React, { useState, useMemo, useEffect, useRef } from "react";
import { supabase, errMsg } from "./lib/supabase";
import { useData, rpc } from "./lib/store";
import Pengguna from "./pages/Pengguna";
import { ECO_NAV, EcoPage } from "./eco";
import logoMark from './assets/brand/logo-mark.png';
import {
  LayoutDashboard,
  Database,
  ShoppingCart,
  Boxes,
  Factory,
  Calculator,
  TrendingUp,
  FileSpreadsheet,
  Menu,
  X,
  Search,
  Plus,
  Edit3,
  Archive,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Sliders,
  Layers,
  ArrowUpRight,
  Download,
  Printer,
  RotateCcw,
  Info,
  Package,
  Scale,
  
  ChevronRight,
  BookmarkCheck,
  LogOut,
  Users,
  Trash2,
  Undo2,
  ArrowLeft,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";

/**
 * ============================================================================
 * RABBIT FRESH — COSTING & PROFITABILITY SYSTEM (PT Jabon Group Nusantara)
 * Single-file React application with full interactive costing, batch traceability,
 * joint cost allocation, reprocessing/Raw Mix 115kg calculator, What-If sandbox,
 * inventory MWA movements, sales/COGS/margin tracking, and exportable reports.
 * ============================================================================
 */

// --- Formatting Helpers ---
const formatIDR = (val, decimals = 0) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(val));
};

const formatCompactIDR = (val) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
  const absVal = Math.abs(Number(val));
  if (absVal >= 1_000_000_000) {
    return `Rp${(Number(val) / 1_000_000_000).toFixed(2).replace(".", ",")} M`;
  }
  if (absVal >= 1_000_000) {
    return `Rp${(Number(val) / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  }
  if (absVal >= 1_000) {
    return `Rp${Math.round(Number(val) / 1_000).toLocaleString("id-ID")} rb`;
  }
  return formatIDR(val, 0);
};

const formatQty = (kg, unit = "kg") => {
  if (kg === null || kg === undefined || Number.isNaN(Number(kg))) return "—";
  if (unit === "g") {
    return `${Math.round(Number(kg) * 1000).toLocaleString("id-ID")} g`;
  }
  return `${Number(kg).toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} kg`;
};

// --- Pemetaan data Supabase -> bentuk data UI (tanpa data dummy) ---
const toNum = (v) => Number(v) || 0;
const ROLE_NAME = { admin: "Admin", operator: "Operator", viewer: "Viewer" };
const RABBIT_CATS = [
  { value: "PEDAGING", label: "PEDAGING" },
  { value: "LOKAL", label: "LOKAL" },
  { value: "HYBRID", label: "HYBRID" },
];
const MATERIAL_ROLES = ["CARCASS", "MEAT", "ORGAN", "FAT", "BONE", "BYPRODUCT", "PROCESSED", "OTHER"].map((v) => ({ value: v, label: v }));
const COST_BASIS = [
  { value: "PER_KG_OUTPUT", label: "per kg packed / output" },
  { value: "PER_KG_INPUT", label: "per kg input" },
  { value: "PER_BATCH", label: "per batch" },
  { value: "PER_HEAD", label: "per ekor" },
];
const BASIS_TEXT = Object.fromEntries(COST_BASIS.map((b) => [b.value, b.label]));

const uiProduct = (r, catById) => ({
  id: r.id, sku: r.sku, name: r.name, category: catById[r.category_id]?.name || "—", uom: r.uom,
  sellingPrice: toNum(r.selling_price), isPreOrder: r.is_preorder, trackInventory: r.track_inventory,
  status: r.status, description: r.description, processingReq: r.processing_req,
});
const dbProduct = (p) => ({ selling_price: toNum(p.sellingPrice), is_preorder: !!p.isPreOrder, status: p.status });
const uiTrading = (r) => ({ id: r.id, code: r.code, product: r.product_name, pricePerKg: toNum(r.price_per_kg), role: r.role, productId: r.product_id });
const dbTrading = (x) => ({ price_per_kg: toNum(x.pricePerKg) });
const uiTier = (r) => ({
  id: r.id, category: r.category, minKg: toNum(r.min_kg), maxKg: toNum(r.max_kg),
  label: r.label || `${toNum(r.min_kg)}–${toNum(r.max_kg)} kg`, pricePerKg: toNum(r.price_per_kg),
});
const dbTier = (x) => ({ price_per_kg: toNum(x.pricePerKg) });
const uiCost = (r) => ({ id: r.id, name: r.name, amount: toNum(r.amount), basisCode: r.basis, basis: (BASIS_TEXT[r.basis] || r.basis) + (r.note ? ` · ${r.note}` : "") });
const dbAmount = (x) => ({ amount: toNum(x.amount) });
const uiOverhead = (r) => ({ id: r.id, name: r.name, amount: toNum(r.amount) });
const uiYield = (r) => ({
  id: r.id, name: r.name, pct: toNum(r.pct), isActual: r.is_actual, estMarketPrice: toNum(r.est_market_price),
  isSellable: r.is_sellable, role: r.output_role, productId: r.product_id,
});
const dbYield = (y) => ({ pct: toNum(y.pct) });
const groupYields = (rows) => ({
  liveToCarcass: rows.filter((r) => r.stage === "LIVE_TO_CARCASS").map(uiYield),
  carcassDeboning: rows.filter((r) => r.stage === "CARCASS_DEBONING").map(uiYield),
  boneDistribution: rows.filter((r) => r.stage === "BONE_DISTRIBUTION").map(uiYield),
});
const uiBatch = (b, pById) => ({
  id: b.id, batchCode: b.batch_code, skuCode: pById[b.product_id]?.sku || "-", productId: b.product_id,
  materialName: b.material_name, role: b.role, origin: b.origin, supplier: b.supplier, qtyKg: toNum(b.qty_kg),
  unitCost: toNum(b.unit_cost), isEstimate: b.is_estimate, date: b.batch_date, headCount: b.head_count,
  avgWeight: toNum(b.avg_weight_kg), rabbitCategory: b.rabbit_category, qtyInitialKg: toNum(b.qty_initial_kg),
});
const uiMove = (m, bById, pById) => {
  const b = bById[m.batch_id] || {};
  return {
    id: m.id, date: m.move_date, batchCode: b.batch_code || "-", skuCode: pById[b.product_id]?.sku || "-",
    type: m.type, origin: b.origin || "-", deltaKg: toNum(m.delta_kg), unitCost: toNum(m.unit_cost), note: m.note,
  };
};
const uiSale = (s) => ({
  id: s.id, date: s.sale_date, invoice: s.invoice_no, customer: s.customer, skuCode: s.sku_code || "-", skuName: s.sku_name,
  origin: s.origin, batchCode: s.batch_code, qtyKg: toNum(s.qty_kg), pricePerKg: toNum(s.price_per_kg),
  discount: toNum(s.discount), unitCogs: toNum(s.unit_cogs),
});
const uiSnap = (s) => ({
  id: s.id, timestamp: new Date(s.created_at).toLocaleString("id-ID"), skuCode: s.sku_code, skuName: s.sku_name,
  scenario: s.scenario, qtyKg: toNum(s.qty_kg), totalHpp: toNum(s.total_hpp), hppPerKg: toNum(s.hpp_per_kg),
  sellingPrice: toNum(s.selling_price), breakdown: Array.isArray(s.breakdown) ? s.breakdown : [],
});

function summarizeSales(list) {
  const revenue = list.reduce((s, item) => s + item.qtyKg * item.pricePerKg - (item.discount || 0), 0);
  const volumeKg = list.reduce((s, item) => s + Number(item.qtyKg || 0), 0);
  const cogs = list.reduce((s, item) => s + item.qtyKg * item.unitCogs, 0);
  const grossProfit = revenue - cogs;
  const grossMarginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
  return { revenue, volumeKg, cogs, grossProfit, grossMarginPct };
}

// CSV aman: escape kutip & cegah formula injection saat dibuka di Excel
function downloadCsv(filename, header, rows) {
  const esc = (v) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function EmptyRow({ cols, text }) {
  return (
    <tr>
      <td colSpan={cols} className="py-6 px-3.5 text-center text-xs text-[#94A3B8]">
        {text}
      </td>
    </tr>
  );
}

function EmptyBox({ text }) {
  return (
    <div className="py-8 px-4 rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] text-center text-xs text-[#94A3B8]">
      {text}
    </div>
  );
}

function DelBtn({ onClick }) {
  return (
    <button type="button" onClick={onClick} title="Hapus" className="p-1 rounded-md text-[#94A3B8] hover:text-red-600 hover:bg-red-50">
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  );
}

// Dialog konfirmasi hapus ("Anda yakin?")
function ConfirmDialog({ box, onClose }) {
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  const run = async () => {
    setBusy(true);
    try {
      await box.onConfirm();
    } finally {
      setBusy(false);
      onClose();
    }
  };
  return (
    <div
      className="fixed inset-0 z-[60] bg-[#0F172A]/45 flex items-center justify-center p-4"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div role="alertdialog" aria-modal="true" aria-labelledby="cf-title"
        className="w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-xl overflow-hidden">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 id="cf-title" className="text-base font-bold text-[#111827]">{box.title}</h3>
              <p className="text-xs text-[#475569] mt-1 leading-relaxed">{box.message}</p>
            </div>
          </div>
          {box.details?.length > 0 && (
            <dl className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-2.5 text-xs divide-y divide-[#E2E8F0]">
              {box.details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-1.5">
                  <dt className="text-[#64748B]">{k}</dt>
                  <dd className="font-semibold text-[#111827] text-right">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {box.effects?.length > 0 && (
            <ul className="rounded-xl bg-[#FFF7ED] border border-orange-200 px-3.5 py-2.5 text-xs text-[#9A3412] space-y-1 list-disc pl-7">
              {box.effects.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          <p className="text-[11px] text-[#94A3B8]">
            Data yang dihapus tidak bisa dikembalikan dari aplikasi. Salinan data lama tetap tercatat di audit log.
          </p>
        </div>
        <div className="px-5 sm:px-6 py-3.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onClose} disabled={busy}
            className="px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#334155] hover:bg-slate-50 disabled:opacity-50">
            Batal
          </button>
          <button type="button" onClick={run} disabled={busy}
            className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60 inline-flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5" /> {busy ? "Menghapus…" : box.confirmLabel || "Ya, hapus"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Form tambah baris singkat untuk tabel master data
function QuickAdd({ fields, onSubmit, label = "Tambah" }) {
  const init = () => Object.fromEntries(fields.map((f) => [f.key, f.default ?? (f.type === "checkbox" ? false : "")]));
  const [v, setV] = useState(init);
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const ok = await onSubmit(v);
    setSaving(false);
    if (ok) setV(init());
  };
  const cls = "w-full px-2 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs";
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2 p-2.5 rounded-xl bg-[#FFF7ED] border border-dashed border-orange-300 text-xs">
      {fields.map((f) => (
        <label key={f.key} className={f.wide ? "flex-1 min-w-[140px]" : "shrink-0"} style={f.wide ? undefined : { width: f.width || 110 }}>
          <span className="block text-[10.5px] font-semibold text-[#9A3412] mb-0.5">{f.label}</span>
          {f.options ? (
            <select value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className={cls}>
              {!f.default && <option value="">—</option>}
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          ) : f.type === "checkbox" ? (
            <input type="checkbox" checked={!!v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.checked })} className="accent-[#EA580C] h-4 w-4 block my-1.5" />
          ) : (
            <input
              type={f.type || "text"}
              step="any"
              required={f.required}
              placeholder={f.placeholder}
              maxLength={f.type === "number" ? undefined : 160}
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
              className={cls}
            />
          )}
        </label>
      ))}
      <button type="submit" disabled={saving} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EA580C] text-white font-semibold hover:bg-[#C2410C] disabled:opacity-60">
        <Plus className="w-3.5 h-3.5" /> {label}
      </button>
    </form>
  );
}

// --- Reusable Status Badge Component ---
function StatusBadge({ type, children }) {
  const styles = {
    sample: "bg-slate-100 text-slate-700 border-slate-200",
    estimate: "bg-amber-50 text-amber-800 border-amber-200",
    actual: "bg-emerald-50 text-emerald-700 border-emerald-200",
    warning: "bg-red-50 text-red-700 border-red-200",
    orange: "bg-orange-50 text-orange-700 border-orange-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full border ${
        styles[type] || styles.sample
      }`}
    >
      {children}
    </span>
  );
}

// --- Main Application Component ---
export default function RabbitFresh() {
  // Navigation & Drawer State
  const [activeNav, setActiveNav] = useState(() => window.location.hash.replace(/^#\/?/, "") || "dashboard");
  // Riwayat halaman untuk tombol "Sebelumnya" (juga tombol Back browser)
  const [navBack, setNavBack] = useState([]);
  const prevNav = useRef(activeNav);
  const goingBack = useRef(false);
  useEffect(() => {
    if (prevNav.current !== activeNav) {
      const from = prevNav.current;
      if (!goingBack.current) setNavBack((s) => [...s.slice(-29), from]);
      goingBack.current = false;
      prevNav.current = activeNav;
    }
    if (window.location.hash.replace(/^#\/?/, "") !== activeNav) window.location.hash = "/" + activeNav;
  }, [activeNav]);
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace(/^#\/?/, "");
      if (h && h !== prevNav.current) setActiveNav(h);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const goPrevious = () => {
    const prev = navBack[navBack.length - 1];
    if (!prev) return;
    goingBack.current = true;
    setNavBack((s) => s.slice(0, -1));
    setActiveNav(prev);
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dashboardMode, setDashboardMode] = useState("overview"); // "overview" | "live"
  const [traceabilityData, setTraceabilityData] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  const toastTimer = useRef(null);
  const notify = (msg, tone = "success", action = null) => {
    clearTimeout(toastTimer.current);
    setToastMsg({ msg, tone, action });
    toastTimer.current = setTimeout(() => setToastMsg(null), action ? (action.ms || 7000) : 3400);
  };

  // --- Data dari Supabase (master data bisa diedit langsung, tersimpan otomatis) ---
  const db = useData();
  const { staff, isAdmin, canWrite, reload } = db;
  const productById = db.productById;
  const categories = useMemo(() => db.categories.map((c) => c.name), [db.categories]);
  const catIdByName = useMemo(() => Object.fromEntries(db.categories.map((c) => [c.name, c.id])), [db.categories]);

  const [products, setProductsLocal] = useState([]);
  const [tradingPrices, setTradingPricesLocal] = useState([]);
  const [rabbitTiers, setRabbitTiersLocal] = useState([]);
  const [directCosts, setDirectCostsLocal] = useState([]);
  const [fixedOverhead, setFixedOverheadLocal] = useState([]);
  const [yields, setYieldsLocal] = useState({ liveToCarcass: [], carcassDeboning: [], boneDistribution: [] });
  useEffect(() => setProductsLocal(db.products.map((r) => uiProduct(r, db.catById))), [db.products, db.catById]);
  useEffect(() => setTradingPricesLocal(db.tradingPrices.filter((r) => r.is_active).map(uiTrading)), [db.tradingPrices]);
  useEffect(() => setRabbitTiersLocal(db.rabbitTiers.map(uiTier)), [db.rabbitTiers]);
  useEffect(() => setDirectCostsLocal(db.directCosts.filter((r) => r.is_active).map(uiCost)), [db.directCosts]);
  useEffect(() => setFixedOverheadLocal(db.overheads.filter((r) => r.is_active).map(uiOverhead)), [db.overheads]);
  useEffect(() => setYieldsLocal(groupYields(db.yields)), [db.yields]);

  // Perubahan inline disimpan ke database (debounce 0,7 detik per baris)
  const saveTimers = useRef({});
  const persistRow = (table, id, payload) => {
    clearTimeout(saveTimers.current[table + id]);
    saveTimers.current[table + id] = setTimeout(async () => {
      const { data, error } = await supabase.from(table).update(payload).eq("id", id).select("id");
      if (error || !data?.length) {
        notify(error ? errMsg(error) : "Perubahan ditolak: hanya admin yang dapat mengubah master data.", "error");
        reload();
      }
    }, 700);
  };
  // --- Riwayat aksi untuk tombol "Urungkan" (undo), terbaru di akhir ---
  const [history, setHistory] = useState([]);
  const pushHistory = (entry) =>
    setHistory((h) => {
      const last = h[h.length - 1];
      const now = Date.now();
      // ketikan beruntun pada baris yang sama digabung jadi satu langkah urungkan
      if (entry.key && last?.key === entry.key && now - last.at < 4000) return [...h.slice(0, -1), { ...last, at: now }];
      return [...h.slice(-29), { ...entry, at: now, uid: now + Math.random() }];
    });
  const undoBusy = useRef(false);
  const handleUndo = async () => {
    if (pendingDel.current) return cancelPendingDelete();
    const entry = history[history.length - 1];
    if (!entry || undoBusy.current) return;
    undoBusy.current = true;
    try {
      await entry.undo();
      setHistory((h) => h.filter((x) => x.uid !== entry.uid));
      notify(`Diurungkan: ${entry.label}`);
    } catch (err) {
      notify(err.message || "Gagal mengurungkan.", "error");
    } finally {
      undoBusy.current = false;
    }
  };
  const undoAction = { label: "Urungkan", onClick: () => handleUndo() };
  // Ctrl+Z / Cmd+Z = Urungkan (kolom teks tetap memakai undo bawaan browser)
  const undoRef = useRef(null);
  undoRef.current = handleUndo;
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      const el = e.target;
      const textual = el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && el.type !== "number" && el.type !== "checkbox");
      if (textual) return;
      e.preventDefault();
      undoRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const describeRow = (r) => r.sku || r.code || r.name || (r.category ? `tier ${r.category} ${r.label || ""}` : "data");
  const replaceRow = (prev, row) =>
    Array.isArray(prev)
      ? prev.map((r) => (r.id === row.id ? row : r))
      : Object.fromEntries(Object.entries(prev).map(([k, arr]) => [k, arr.map((r) => (r.id === row.id ? row : r))]));

  const syncSetter = (setLocal, table, toDb, flatten = (x) => x) => {
    const setter = (upd, opts = {}) =>
      setLocal((prev) => {
        const next = typeof upd === "function" ? upd(prev) : upd;
        const before = new Map(flatten(prev).map((r) => [r.id, r]));
        flatten(next).forEach((r) => {
          const old = before.get(r.id);
          if (old && old !== r) {
            persistRow(table, r.id, toDb(r));
            if (!opts.silent && isAdmin)
              pushHistory({
                key: table + ":" + r.id,
                label: `Ubah ${describeRow(old)}`,
                undo: async () => setter((cur) => replaceRow(cur, old), { silent: true }),
              });
          }
        });
        return next;
      });
    return setter;
  };
  const setProducts = syncSetter(setProductsLocal, "products", dbProduct);
  const setTradingPrices = syncSetter(setTradingPricesLocal, "trading_prices", dbTrading);
  const setRabbitTiers = syncSetter(setRabbitTiersLocal, "rabbit_tiers", dbTier);
  const setDirectCosts = syncSetter(setDirectCostsLocal, "direct_costs", dbAmount);
  const setFixedOverhead = syncSetter(setFixedOverheadLocal, "overhead_costs", dbAmount);
  const setYields = syncSetter(setYieldsLocal, "yield_params", dbYield, (y) => [
    ...y.liveToCarcass, ...y.carcassDeboning, ...y.boneDistribution,
  ]);

  const insertRow = async (table, payload, reloadKey) => {
    const { data, error } = await supabase.from(table).insert(payload).select("id").single();
    if (error) {
      notify(errMsg(error), "error");
      return false;
    }
    const label = `Tambah ${describeRow(payload)}`;
    pushHistory({
      label,
      undo: async () => {
        const { error: e2, count } = await supabase.from(table).delete({ count: "exact" }).eq("id", data.id);
        if (e2) throw new Error(errMsg(e2));
        if (!count) throw new Error("Data sudah tidak ada atau tidak bisa dihapus.");
        reload([reloadKey]);
      },
    });
    notify("Data berhasil ditambahkan.", "success", undoAction);
    reload([reloadKey]);
    return true;
  };
  const [confirmBox, setConfirmBox] = useState(null);
  const closeConfirm = React.useCallback(() => setConfirmBox(null), []);
  const askConfirm = (box) => {
    if (!isAdmin) return notify("Hanya admin yang bisa menghapus data. Hubungi admin bila ada salah input.", "error");
    setConfirmBox(box);
  };
  const deleteRow = (table, id, reloadKey, label, extra = {}) =>
    askConfirm({
      title: extra.title || "Hapus data ini?",
      message: label ? <>Data <strong>{label}</strong> akan dihapus permanen dari database.</> : "Data ini akan dihapus permanen dari database.",
      details: extra.details,
      effects: extra.effects,
      onConfirm: async () => {
        const { data: raw } = await supabase.from(table).select("*").eq("id", id).maybeSingle();
        const { error, count } = await supabase.from(table).delete({ count: "exact" }).eq("id", id);
        if (error) return notify(errMsg(error), "error");
        if (!count) return notify("Data tidak terhapus (mungkin sudah dihapus atau Anda tidak punya akses).", "error");
        if (raw)
          pushHistory({
            label: `Hapus ${label || "data"}`,
            undo: async () => {
              const { error: e2 } = await supabase.from(table).insert(raw);
              if (e2) throw new Error(errMsg(e2));
              reload([reloadKey]);
            },
          });
        notify(`${label || "Data"} berhasil dihapus.`, "success", raw ? undoAction : null);
        reload([reloadKey]);
      },
    });

  const handleDeleteBatch = (b) => {
    const raw = db.batches.find((x) => x.id === b.id) || {};
    const fromRun = raw.source_run_id;
    const run = fromRun ? db.runs.find((r) => r.id === fromRun) : null;
    const siblings = fromRun ? db.batches.filter((x) => x.source_run_id === fromRun) : [];
    askConfirm(
      fromRun
        ? {
            title: "Hapus hasil produksi ini?",
            message: <>Batch <strong>{b.batchCode}</strong> adalah hasil produksi <strong>{run?.run_code || "-"}</strong>. Agar stok tetap benar, seluruh hasil produksi tersebut ikut dihapus.</>,
            details: [["Produksi", run?.run_code || "-"], ["Tanggal", run?.run_date || b.date], ["Batch hasil", siblings.map((x) => x.batch_code).join(", ")]],
            effects: [`${siblings.length} batch hasil produksi dihapus beserta mutasi stoknya`, "Stok bahan baku yang dipakai dikembalikan ke batch asalnya"],
            confirmLabel: "Ya, hapus produksi",
            onConfirm: () => scheduleDelete("delete_batch", { p_batch_id: b.id }, `Produksi ${run?.run_code || ""}`, siblings.map((x) => x.id)),
          }
        : {
            title: "Hapus batch stok ini?",
            message: <>Batch <strong>{b.batchCode}</strong> akan dihapus permanen dari database.</>,
            details: [["Material", b.materialName], ["Supplier", b.supplier || "-"], ["Sisa stok", formatQty(b.qtyKg)], ["Nilai", formatIDR(b.qtyKg * b.unitCost)]],
            effects: ["Batch dan seluruh riwayat mutasi stoknya ikut dihapus", "Bila batch sudah terjual / dipakai produksi, penghapusan akan ditolak"],
            onConfirm: () => scheduleDelete("delete_batch", { p_batch_id: b.id }, `Batch ${b.batchCode}`, [b.id]),
          }
    );
  };

  const handleDeleteSale = (s) =>
    askConfirm({
      title: "Hapus penjualan ini?",
      message: <>Faktur <strong>{s.invoice}</strong> akan dihapus permanen dari database.</>,
      details: [["Customer", s.customer], ["SKU", s.skuCode], ["Qty", formatQty(s.qtyKg)], ["Revenue", formatIDR(s.qtyKg * s.pricePerKg - (s.discount || 0))]],
      effects: [`Stok ${formatQty(s.qtyKg)} dikembalikan ke batch ${s.batchCode}`, "Omzet, COGS, dan laba di dashboard ikut terkoreksi"],
      onConfirm: () => scheduleDelete("delete_sale", { p_sale_id: s.id }, `Penjualan ${s.invoice}`, [s.id]),
    });

  const runDelete = async (fn, args) => {
    try {
      const code = await rpc(fn, args);
      notify(`${code || "Data"} berhasil dihapus.`);
    } catch (err) {
      notify(err.message, "error");
    }
    reload(["batches", "movements", "runs", "sales"]);
  };

  // Hapus transaksi ditunda 8 detik: selama itu bisa diurungkan, setelahnya dijalankan di database.
  const UNDO_WINDOW = 8000;
  const [hiddenIds, setHiddenIds] = useState(() => new Set());
  const pendingDel = useRef(null);
  const flushPendingDelete = () => {
    const p = pendingDel.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingDel.current = null;
    runDelete(p.fn, p.args).finally(() =>
      setHiddenIds((s) => { const n = new Set(s); p.hide.forEach((x) => n.delete(x)); return n; })
    );
  };
  const cancelPendingDelete = () => {
    const p = pendingDel.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingDel.current = null;
    setHiddenIds((s) => { const n = new Set(s); p.hide.forEach((x) => n.delete(x)); return n; });
    notify(`Diurungkan: ${p.label} batal dihapus.`);
  };
  const scheduleDelete = (fn, args, label, hide) => {
    flushPendingDelete();
    setHiddenIds((s) => new Set([...s, ...hide]));
    pendingDel.current = { fn, args, label, hide, timer: setTimeout(flushPendingDelete, UNDO_WINDOW) };
    notify(`${label} dihapus.`, "success", { label: "Urungkan", onClick: cancelPendingDelete, ms: UNDO_WINDOW });
  };
  useEffect(() => {
    const onLeave = () => flushPendingDelete();
    window.addEventListener("pagehide", onLeave);
    return () => { window.removeEventListener("pagehide", onLeave); flushPendingDelete(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeProducts = useMemo(() => products.filter((p) => p.status === "ACTIVE"), [products]);
  const skuOptions = useMemo(() => activeProducts.map((p) => ({ value: p.id, label: p.sku })), [activeProducts]);
  const yieldFields = (full) => [
    { key: "name", label: "Output", placeholder: "Carcass", required: true, wide: true },
    { key: "pct", label: "Yield %", type: "number", required: true, width: 70 },
    ...(full
      ? [
          { key: "est_market_price", label: "Harga pasar est./kg", type: "number", width: 120 },
          { key: "output_role", label: "Jenis", options: MATERIAL_ROLES, default: "BYPRODUCT", width: 105 },
          { key: "product_id", label: "SKU stok", options: skuOptions, width: 120 },
          { key: "is_sellable", label: "Dijual", type: "checkbox", default: true, width: 45 },
          { key: "is_actual", label: "Actual", type: "checkbox", default: false, width: 45 },
        ]
      : []),
  ];
  const addYield = (stage, v) =>
    insertRow("yield_params", {
      stage, name: v.name.trim(), pct: Number(v.pct) || 0, est_market_price: Number(v.est_market_price) || 0,
      output_role: v.output_role || "BYPRODUCT", product_id: v.product_id || null,
      is_sellable: v.is_sellable ?? true, is_actual: !!v.is_actual,
    }, "yields");

  // Operasional (hanya baca; perubahan lewat fungsi server)
  const batches = useMemo(
    () => db.batches.filter((b) => Number(b.qty_kg) > 0.0005 && !hiddenIds.has(b.id)).map((b) => uiBatch(b, productById)),
    [db.batches, productById, hiddenIds]
  );
  const allBatchById = useMemo(() => Object.fromEntries(db.batches.map((b) => [b.id, b])), [db.batches]);
  const movements = useMemo(() => db.movements.map((m) => uiMove(m, allBatchById, productById)), [db.movements, allBatchById, productById]);
  const sales = useMemo(() => db.sales.filter((s) => s.status === "POSTED" && !hiddenIds.has(s.id)).map(uiSale), [db.sales, hiddenIds]);
  const snapshots = useMemo(() => db.snapshots.map(uiSnap), [db.snapshots]);
  const mixBatches = useMemo(() => batches.filter((b) => b.role !== "LIVE_RABBIT"), [batches]);

  const findCostRate = (re) => Number(directCosts.find((c) => re.test(c.name))?.amount || 0);
  const masterPackagingRate = findCostRate(/packag|kemas/i);
  const masterGrindingRate = findCostRate(/(meat|daging).*(grind|giling)|(grind|giling).*(meat|daging)|^meat grinding|^giling daging/i);

  // Product Master UI State
  const [skuSearch, setSkuSearch] = useState("");
  const [skuCategory, setSkuCategory] = useState("ALL");
  const [showArchived, setShowArchived] = useState(false);
  const [editingSku, setEditingSku] = useState(null);
  const [newSkuForm, setNewSkuForm] = useState({ sku: "", name: "", category: "", uom: "kg", sellingPrice: "", isPreOrder: false, description: "" });

  // Weight Tier Checker State
  const [checkCategory, setCheckCategory] = useState("PEDAGING");
  const [checkWeight, setCheckWeight] = useState("");

  // Procurement Form State
  const [procSource, setProcSource] = useState("TRADING");
  const [procSupplier, setProcSupplier] = useState("");
  const [procItemId, setProcItemId] = useState("");
  const [procRabbitCat, setProcRabbitCat] = useState("PEDAGING");
  const [procRabbitWeight, setProcRabbitWeight] = useState("");
  const [procHeadCount, setProcHeadCount] = useState("");
  const [procQtyKg, setProcQtyKg] = useState("");
  const [procExtraCost, setProcExtraCost] = useState("");
  useEffect(() => {
    if (!tradingPrices.find((x) => x.id === procItemId) && tradingPrices.length) setProcItemId(tradingPrices[0].id);
  }, [tradingPrices, procItemId]);

  // Joint Cost Calculator State
  const [jointModule, setJointModule] = useState("SLAUGHTER"); // "SLAUGHTER" | "DEBONING"
  const [jointAllocationMode, setJointAllocationMode] = useState("NRV"); // "NRV" | "PHYSICAL"
  const [slaughterCat, setSlaughterCat] = useState("PEDAGING");
  const [slaughterAvgWeight, setSlaughterAvgWeight] = useState("");
  const [slaughterHeads, setSlaughterHeads] = useState("");
  const [slaughterExtraCost, setSlaughterExtraCost] = useState("");
  const [jointBatchId, setJointBatchId] = useState("");
  const [deboneKg, setDeboneKg] = useState("");

  // Reprocessing / Transformation State (Defaults to Raw Mix 115 kg test case)
  const [mixTotalKg, setMixTotalKg] = useState("");
  const [meatPct, setMeatPct] = useState("85");
  const [organPct, setOrganPct] = useState("10");
  const [fatPct, setFatPct] = useState("5");
  const [selectedMeatBatchId, setSelectedMeatBatchId] = useState("");
  const [selectedOrganBatchId, setSelectedOrganBatchId] = useState("");
  const [selectedFatBatchId, setSelectedFatBatchId] = useState("");
  const [includeGrindingCost, setIncludeGrindingCost] = useState(false);
  const [includePackagingCost, setIncludePackagingCost] = useState(true);

  // Universal HPP Calculator + What-If Sandbox State
  const [hppScenario, setHppScenario] = useState("MIXED_SOURCE");
  const [hppSkuCode, setHppSkuCode] = useState("");
  
  const [whatIfEnabled, setWhatIfEnabled] = useState(false);
  const [whatIfPriceShiftPct, setWhatIfPriceShiftPct] = useState(0);
  const [whatIfPackagingRate, setWhatIfPackagingRate] = useState("");
  const [whatIfSellingPriceOverride, setWhatIfSellingPriceOverride] = useState("");

  // Sales Form State
  const [saleCustomer, setSaleCustomer] = useState("");
  const [saleSkuCode, setSaleSkuCode] = useState("");
  const [saleBatchId, setSaleBatchId] = useState("");
  const [saleQtyKg, setSaleQtyKg] = useState("");
  const [salePricePerKg, setSalePricePerKg] = useState("");
  const [saleDiscount, setSaleDiscount] = useState("");
  const [busy, setBusy] = useState(false);

  // --- Computed Values ---
  const totalFixedOverhead = useMemo(
    () => fixedOverhead.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [fixedOverhead]
  );

  const activeSkuCount = useMemo(
    () => products.filter((p) => p.status === "ACTIVE").length,
    [products]
  );

  const inventorySummary = useMemo(() => {
    const totalKg = batches.reduce((s, b) => s + Number(b.qtyKg || 0), 0);
    const totalValue = batches.reduce((s, b) => s + Number(b.qtyKg || 0) * Number(b.unitCost || 0), 0);
    const byOrigin = {
      TRADING: batches.filter((b) => b.origin === "TRADING").reduce((s, b) => s + b.qtyKg * b.unitCost, 0),
      OWN_PRODUCTION: batches.filter((b) => b.origin === "OWN_PRODUCTION").reduce((s, b) => s + b.qtyKg * b.unitCost, 0),
      REPROCESSING: batches.filter((b) => b.origin === "REPROCESSING").reduce((s, b) => s + b.qtyKg * b.unitCost, 0),
      MIXED: batches.filter((b) => b.origin === "MIXED").reduce((s, b) => s + b.qtyKg * b.unitCost, 0),
    };
    return { totalKg, totalValue, byOrigin };
  }, [batches]);

  const salesSummary = useMemo(() => summarizeSales(sales), [sales]);
  const monthKey = new Date().toISOString().slice(0, 7);
  const dashSales = useMemo(
    () => (dashboardMode === "live" ? summarizeSales(sales.filter((s) => String(s.date).startsWith(monthKey))) : salesSummary),
    [dashboardMode, sales, salesSummary, monthKey]
  );

  // Weight Tier Lookup Helper (No silent fallback to arbitrary price)
  const findRabbitTier = (category, weightKg) => {
    const w = Number(weightKg);
    if (Number.isNaN(w) || w <= 0) return { matched: null, warning: null, empty: true };
    const found = rabbitTiers.find(
      (t) => t.category === category && w >= Number(t.minKg) && w <= Number(t.maxKg)
    );
    if (!found) {
      return {
        matched: null,
        warning: `Unclassified Weight: Bobot ${w} kg untuk kategori ${category} berada di luar rentang harga master. Periksa atau tambahkan tier bobot.`,
      };
    }
    return { matched: found, warning: null };
  };

  // Raw Mix / Reprocessing Calculation
  const rawMixCalc = useMemo(() => {
    const total = Math.max(0, Number(mixTotalKg) || 0);
    const mPct = Number(meatPct) || 0;
    const oPct = Number(organPct) || 0;
    const fPct = Number(fatPct) || 0;
    const pctSum = mPct + oPct + fPct;

    const meatKg = (total * mPct) / 100;
    const organKg = (total * oPct) / 100;
    const fatKg = (total * fPct) / 100;

    const meatBatch = batches.find((b) => b.id === selectedMeatBatchId) || null;
    const organBatch = batches.find((b) => b.id === selectedOrganBatchId) || null;
    const fatBatch = batches.find((b) => b.id === selectedFatBatchId) || null;

    const shiftFactor = whatIfEnabled ? 1 + Number(whatIfPriceShiftPct) / 100 : 1;
    const pkgRate = whatIfEnabled && whatIfPackagingRate !== "" ? Number(whatIfPackagingRate) || 0 : masterPackagingRate;
    const grindRate = masterGrindingRate;

    const meatCost = meatKg * (meatBatch?.unitCost || 0) * shiftFactor;
    const organCost = organKg * (organBatch?.unitCost || 0) * shiftFactor;
    const fatCost = fatKg * (fatBatch?.unitCost || 0) * shiftFactor;
    const grindingCost = includeGrindingCost ? total * grindRate : 0;
    const packagingCost = includePackagingCost ? total * pkgRate : 0;

    const totalHpp = meatCost + organCost + fatCost + grindingCost + packagingCost;
    const hppPerKg = total > 0 ? totalHpp / total : 0;
    const targetSku = products.find((p) => p.sku === hppSkuCode) || null;
    const sellingPrice =
      whatIfEnabled && whatIfSellingPriceOverride !== ""
        ? Number(whatIfSellingPriceOverride) || 0
        : Number(targetSku?.sellingPrice || 0);

    const grossProfitPerKg = sellingPrice - hppPerKg;
    const grossMarginPct = sellingPrice > 0 ? (grossProfitPerKg / sellingPrice) * 100 : 0;

    return { pkgRate, total, pctSum,
      meatKg,
      organKg,
      fatKg,
      meatBatch,
      organBatch,
      fatBatch,
      meatCost,
      organCost,
      fatCost,
      grindingCost,
      packagingCost,
      totalHpp,
      hppPerKg,
      sellingPrice,
      grossProfitPerKg,
      grossMarginPct,
      targetSku,
    };
  }, [
    mixTotalKg,
    meatPct,
    organPct,
    fatPct,
    selectedMeatBatchId,
    selectedOrganBatchId,
    selectedFatBatchId,
    batches,
    includeGrindingCost,
    includePackagingCost,
    masterPackagingRate, masterGrindingRate, whatIfEnabled, whatIfPriceShiftPct, whatIfPackagingRate,
    whatIfSellingPriceOverride,
    products,
    hppSkuCode,
  ]);

  // Joint Cost Allocation Engine Calculation (potong kelinci hidup / deboning karkas)
  const jointCandidates = useMemo(
    () => batches.filter((b) => b.role === (jointModule === "DEBONING" ? "CARCASS" : "LIVE_RABBIT")),
    [batches, jointModule]
  );
  const jointBatch = jointCandidates.find((b) => b.id === jointBatchId) || null;
  useEffect(() => {
    if (!jointBatch || jointModule !== "SLAUGHTER") return;
    if (jointBatch.rabbitCategory) setSlaughterCat(jointBatch.rabbitCategory);
    const heads = jointBatch.headCount
      ? Math.round((jointBatch.headCount * jointBatch.qtyKg) / (jointBatch.qtyInitialKg || jointBatch.qtyKg))
      : 0;
    if (heads > 0) {
      setSlaughterHeads(String(heads));
      setSlaughterAvgWeight(String(Number((jointBatch.qtyKg / heads).toFixed(3))));
    } else if (jointBatch.avgWeight) {
      setSlaughterAvgWeight(String(jointBatch.avgWeight));
      setSlaughterHeads(String(Math.max(1, Math.round(jointBatch.qtyKg / jointBatch.avgWeight))));
    }
  }, [jointBatch?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (jointBatch && jointModule === "DEBONING") setDeboneKg(String(jointBatch.qtyKg));
  }, [jointBatch?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const jointCostCalc = useMemo(() => {
    const debone = jointModule === "DEBONING";
    const heads = debone ? 0 : Math.max(0, Number(slaughterHeads) || 0);
    const avgW = Number(slaughterAvgWeight) || 0;
    const totalLiveKg = debone ? Math.max(0, Number(deboneKg) || 0) : heads * avgW;
    const tierLookup = debone || jointBatch ? { matched: null, warning: null } : findRabbitTier(slaughterCat, avgW);
    const basePricePerKg = jointBatch ? jointBatch.unitCost : tierLookup.matched ? tierLookup.matched.pricePerKg : 0;
    const shift = whatIfEnabled ? 1 + Number(whatIfPriceShiftPct) / 100 : 1;
    const effectivePricePerKg = basePricePerKg * shift;
    const extra = Number(slaughterExtraCost) || 0;
    const totalJointCost = totalLiveKg * effectivePricePerKg + extra;

    const source = debone ? yields.carcassDeboning : yields.liveToCarcass;
    const rows = source.map((y) => {
      const qtyKg = (totalLiveKg * Number(y.pct)) / 100;
      const isNonSellable = !y.isSellable;
      const estMarketPrice = Number(y.estMarketPrice) || 0;
      const relativeValue = isNonSellable ? 0 : qtyKg * estMarketPrice;
      return { ...y, qtyKg, isNonSellable, estMarketPrice, relativeValue };
    });

    const totalRelativeValue = rows.reduce((s, r) => s + r.relativeValue, 0);
    const totalOutputKg = rows.reduce((s, r) => s + r.qtyKg, 0);
    const sellableKg = rows.filter((r) => !r.isNonSellable).reduce((s, r) => s + r.qtyKg, 0);
    const massBalanceDiffKg = totalLiveKg - totalOutputKg;

    const allocatedRows = rows.map((r) => {
      const sharePct = r.isNonSellable
        ? 0
        : jointAllocationMode === "NRV"
        ? totalRelativeValue > 0 ? (r.relativeValue / totalRelativeValue) * 100 : 0
        : sellableKg > 0 ? (r.qtyKg / sellableKg) * 100 : 0;
      const allocatedCost = (totalJointCost * sharePct) / 100;
      const costPerKg = r.qtyKg > 0 ? allocatedCost / r.qtyKg : 0;
      return { ...r, sharePct, allocatedCost, costPerKg };
    });
    const sumAllocated = allocatedRows.reduce((s, r) => s + r.allocatedCost, 0);

    return {
      debone, heads, avgW, totalLiveKg, tierLookup, effectivePricePerKg, extra, totalJointCost,
      totalOutputKg, massBalanceDiffKg, allocatedRows, sumAllocated, basisOk: totalRelativeValue > 0 || jointAllocationMode === "PHYSICAL",
    };
  }, [
    jointModule, jointBatch, deboneKg, slaughterHeads, slaughterAvgWeight, slaughterCat, slaughterExtraCost,
    rabbitTiers, yields, jointAllocationMode, whatIfEnabled, whatIfPriceShiftPct,
  ]);

  const saleBatches = useMemo(() => {
    const p = products.find((x) => x.sku === saleSkuCode);
    return p ? mixBatches.filter((b) => b.productId === p.id).sort((a, b) => String(a.date).localeCompare(String(b.date))) : [];
  }, [products, saleSkuCode, mixBatches]);

  const todayStr = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };
  const guardWrite = () => {
    if (!canWrite) {
      notify("Peran Anda hanya bisa melihat. Pencatatan dilakukan oleh admin/operator.", "error");
      return false;
    }
    return true;
  };
  const guardReal = () => {
    if (whatIfEnabled) {
      notify("Matikan What-If Sandbox dulu sebelum mencatat transaksi nyata.", "error");
      return false;
    }
    return true;
  };

  // --- Handlers ---
  const handleAddSku = async (e) => {
    e.preventDefault();
    const sku = newSkuForm.sku.trim().toUpperCase();
    if (!sku || !newSkuForm.name.trim()) {
      notify("Kode SKU dan Nama Produk wajib diisi.", "error");
      return;
    }
    if (!/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(sku)) {
      notify("Kode SKU hanya boleh huruf, angka, dan tanda minus (contoh: RF-KRK-0910).", "error");
      return;
    }
    const ok = await insertRow("products", {
      sku,
      name: newSkuForm.name.trim(),
      category_id: catIdByName[newSkuForm.category] ?? null,
      uom: newSkuForm.uom || "kg",
      selling_price: Number(newSkuForm.sellingPrice) || 0,
      is_preorder: Boolean(newSkuForm.isPreOrder),
      description: newSkuForm.description.trim(),
    }, "products");
    if (ok) setNewSkuForm({ sku: "", name: "", category: newSkuForm.category, uom: "kg", sellingPrice: "", isPreOrder: false, description: "" });
  };

  const handleToggleArchiveSku = (id) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: p.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE" } : p))
    );
    notify("Status SKU diperbarui.");
  };

  const handleTogglePreOrder = (id) => {
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, isPreOrder: !p.isPreOrder } : p)));
  };

  const handleRecordPurchase = async (e) => {
    e.preventDefault();
    if (!guardWrite() || !guardReal()) return;
    const live = procSource !== "TRADING";
    const heads = Number(procHeadCount) || 0;
    const qty = Number(procQtyKg) > 0 ? Number(procQtyKg) : live ? (Number(procRabbitWeight) || 0) * heads : 0;
    if (!procSupplier.trim()) {
      notify("Nama supplier wajib diisi.", "error");
      return;
    }
    if (!qty || qty <= 0) {
      notify("Quantity (kg) harus lebih dari 0.", "error");
      return;
    }
    if (!live && !procItemId) {
      notify("Pilih produk trading. Isi dulu Trading Purchase Price di Master Data.", "error");
      return;
    }
    if (live) {
      const lookup = findRabbitTier(procRabbitCat, procRabbitWeight);
      if (!lookup.matched) {
        notify(lookup.warning || "Masukkan bobot rata-rata kelinci (> 0 kg).", "error");
        return;
      }
    }
    setBusy(true);
    try {
      const b = await rpc("record_purchase", {
        p_source: live ? "LIVE_RABBIT" : "TRADING",
        p_supplier: procSupplier,
        p_qty_kg: qty,
        p_extra_cost: Number(procExtraCost) || 0,
        p_trading_price_id: live ? null : procItemId,
        p_unit_price: null,
        p_rabbit_category: live ? procRabbitCat : null,
        p_avg_weight_kg: live ? Number(procRabbitWeight) : null,
        p_head_count: live && heads > 0 ? Math.round(heads) : null,
        p_batch_date: todayStr(),
        p_expiry_date: null,
        p_note: "",
      });
      pushHistory({ label: `Pembelian ${b.batch_code}`, undo: async () => { await rpc("delete_batch", { p_batch_id: b.id }); reload(["batches", "movements"]); } });
      notify(`Batch ${b.batch_code} (${formatQty(qty)}) tercatat pada unit cost ${formatIDR(b.unit_cost)}/kg.`, "success", undoAction);
      setProcQtyKg("");
      setProcExtraCost("");
      setProcHeadCount("");
      reload(["batches", "movements"]);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePostJoint = async () => {
    if (!guardWrite() || !guardReal() || !jointBatch) return;
    const c = jointCostCalc;
    if (c.totalLiveKg <= 0) return notify("Berat input harus lebih dari 0 kg.", "error");
    if (c.totalLiveKg > jointBatch.qtyKg + 1e-6)
      return notify(`Stok batch ${jointBatch.batchCode} hanya ${formatQty(jointBatch.qtyKg)}.`, "error");
    const outputs = c.allocatedRows.filter((r) => r.qtyKg > 0).map((r) => ({
      name: r.name, qty_kg: Number(r.qtyKg.toFixed(4)), market_price: r.estMarketPrice,
      sellable: !r.isNonSellable, role: r.role || "BYPRODUCT", product_id: r.productId || null,
    }));
    if (!outputs.length) return notify("Isi parameter yield di Master Data terlebih dahulu.", "error");
    if (!c.basisOk) return notify("Isi harga pasar estimasi (NRV) untuk output yang dijual di Master Data.", "error");
    setBusy(true);
    try {
      const run = await rpc("post_joint_process", {
        p_run_type: jointModule,
        p_input_batch_id: jointBatch.id,
        p_input_kg: Number(c.totalLiveKg.toFixed(4)),
        p_extra_cost: Number(slaughterExtraCost) || 0,
        p_alloc_mode: jointAllocationMode,
        p_outputs: outputs,
        p_is_actual: c.allocatedRows.length > 0 && c.allocatedRows.every((r) => r.isActual),
        p_run_date: todayStr(),
        p_note: "",
      });
      pushHistory({ label: `Produksi ${run.run_code}`, undo: async () => { await rpc("delete_production_run", { p_run_id: run.id }); reload(["batches", "movements", "runs"]); } });
      notify(`${run.run_code} terposting: ${(run.outputs || []).filter((o) => o.batch_code).length} batch output dibuat.`, "success", undoAction);
      setJointBatchId("");
      reload(["batches", "movements", "runs"]);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteRawMixBatch = async () => {
    if (!guardWrite() || !guardReal()) return;
    if (!rawMixCalc.targetSku) {
      notify("Pilih Output SKU terlebih dahulu.", "error");
      return;
    }
    if (rawMixCalc.total <= 0) {
      notify("Total output Raw Mix harus > 0 kg.", "error");
      return;
    }
    if (Math.abs(rawMixCalc.pctSum - 100) > 0.01) {
      notify(`Komposisi bahan saat ini ${rawMixCalc.pctSum}%. Sesuaikan hingga total 100%.`, "error");
      return;
    }
    const parts = [
      { label: "Meat", kg: rawMixCalc.meatKg, batch: rawMixCalc.meatBatch },
      { label: "Liver/Kidney", kg: rawMixCalc.organKg, batch: rawMixCalc.organBatch },
      { label: "Fat", kg: rawMixCalc.fatKg, batch: rawMixCalc.fatBatch },
    ].filter((p) => p.kg > 0);
    const missing = parts.find((p) => !p.batch);
    if (missing) {
      notify(`Pilih batch sumber untuk ${missing.label}.`, "error");
      return;
    }
    const need = {};
    parts.forEach((p) => { need[p.batch.id] = (need[p.batch.id] || 0) + p.kg; });
    const short = parts.find((p) => need[p.batch.id] > p.batch.qtyKg + 1e-6);
    if (short) {
      notify(`Stok batch ${short.batch.batchCode} hanya ${formatQty(short.batch.qtyKg)}.`, "error");
      return;
    }
    const extraCosts = [];
    if (rawMixCalc.grindingCost > 0) extraCosts.push({ name: "Meat grinding", amount: Math.round(rawMixCalc.grindingCost) });
    if (rawMixCalc.packagingCost > 0) extraCosts.push({ name: "Packaging", amount: Math.round(rawMixCalc.packagingCost) });
    setBusy(true);
    try {
      const run = await rpc("post_reprocess", {
        p_output_product_id: rawMixCalc.targetSku.id,
        p_output_kg: rawMixCalc.total,
        p_lines: parts.map((p) => ({ batch_id: p.batch.id, qty_kg: Number(p.kg.toFixed(4)) })),
        p_extra_costs: extraCosts,
        p_run_date: todayStr(),
        p_note: `Raw Mix ${meatPct}/${organPct}/${fatPct}`,
      });
      const out = run.outputs?.[0];
      pushHistory({ label: `Raw Mix ${out?.batch_code || run.run_code}`, undo: async () => { await rpc("delete_production_run", { p_run_id: run.id }); reload(["batches", "movements", "runs"]); } });
      notify(`Batch produksi ${out?.batch_code} (${formatQty(rawMixCalc.total)}) selesai dengan HPP ${formatIDR(out?.unit_cost)}/kg.`, "success", undoAction);
      reload(["batches", "movements", "runs"]);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSnapshot = async () => {
    if (!guardWrite()) return;
    if (!rawMixCalc.targetSku || rawMixCalc.total <= 0) {
      notify("Pilih Target SKU dan isi Qty terlebih dahulu.", "error");
      return;
    }
    const comp = (label, pct, kg, batch, cost) => ({
      label: `${label} (${pct}% — ${formatQty(kg)})`,
      batch: batch ? `${batch.batchCode} (${batch.origin})` : "-",
      cost: Math.round(cost),
      note: `${formatQty(kg)} material input`,
    });
    setBusy(true);
    const { data: snapRow, error } = await supabase.from("hpp_snapshots").insert({
      sku_code: rawMixCalc.targetSku.sku,
      sku_name: rawMixCalc.targetSku.name,
      scenario: whatIfEnabled ? `${hppScenario} (WHAT-IF SIM)` : hppScenario,
      qty_kg: rawMixCalc.total,
      total_hpp: Math.round(rawMixCalc.totalHpp),
      hpp_per_kg: Math.round(rawMixCalc.hppPerKg),
      selling_price: Math.round(rawMixCalc.sellingPrice),
      is_whatif: whatIfEnabled,
      breakdown: [
        comp("Meat", meatPct, rawMixCalc.meatKg, rawMixCalc.meatBatch, rawMixCalc.meatCost),
        comp("Liver/Kidney", organPct, rawMixCalc.organKg, rawMixCalc.organBatch, rawMixCalc.organCost),
        comp("Fat", fatPct, rawMixCalc.fatKg, rawMixCalc.fatBatch, rawMixCalc.fatCost),
        { label: `Meat grinding (${formatQty(rawMixCalc.total)})`, batch: "-", cost: Math.round(rawMixCalc.grindingCost), note: "Direct processing cost" },
        { label: `Packaging (${formatQty(rawMixCalc.total)})`, batch: "PKG-STD", cost: Math.round(rawMixCalc.packagingCost), note: "Direct packaging cost" },
      ],
    }).select("id").single();
    setBusy(false);
    if (error) return notify(errMsg(error), "error");
    pushHistory({
      label: `Snapshot HPP ${rawMixCalc.targetSku.sku}`,
      undo: async () => {
        const { error: e2, count } = await supabase.from("hpp_snapshots").delete({ count: "exact" }).eq("id", snapRow.id);
        if (e2) throw new Error(errMsg(e2));
        if (!count) throw new Error("Snapshot sudah lebih dari 30 menit; minta admin untuk menghapusnya.");
        reload(["snapshots"]);
      },
    });
    notify("Snapshot HPP tersimpan ke riwayat historis (tidak mengubah data transaksi lalu).", "success", undoAction);
    reload(["snapshots"]);
  };

  const handleRecordSale = async (e) => {
    e.preventDefault();
    if (!guardWrite() || !guardReal()) return;
    const qty = Number(saleQtyKg);
    const price = Number(salePricePerKg);
    const disc = Number(saleDiscount) || 0;
    if (!saleCustomer.trim()) {
      notify("Nama customer wajib diisi.", "error");
      return;
    }
    if (!saleSkuCode) {
      notify("Pilih SKU yang dijual.", "error");
      return;
    }
    if (!qty || qty <= 0) {
      notify("Kuantitas penjualan harus > 0 kg.", "error");
      return;
    }
    if (!(price >= 0) || salePricePerKg === "") {
      notify("Isi harga jual per kg.", "error");
      return;
    }
    // Pilih batch: manual, atau FIFO (batch tertua yang stoknya cukup)
    const batch = saleBatchId ? saleBatches.find((b) => b.id === saleBatchId) : saleBatches.find((b) => b.qtyKg + 1e-6 >= qty);
    if (!batch) {
      notify(
        saleBatches.length
          ? `Tidak ada satu batch dengan stok ≥ ${formatQty(qty)}. Pecah transaksi atau pilih batch secara manual.`
          : "Belum ada stok batch untuk SKU ini.",
        "error"
      );
      return;
    }
    setBusy(true);
    try {
      const s = await rpc("record_sale", {
        p_batch_id: batch.id,
        p_customer: saleCustomer,
        p_qty_kg: qty,
        p_price_per_kg: price,
        p_discount: disc,
        p_sale_date: todayStr(),
        p_note: "",
      });
      pushHistory({ label: `Penjualan ${s.invoice_no}`, undo: async () => { await rpc("delete_sale", { p_sale_id: s.id }); reload(["sales", "batches", "movements"]); } });
      notify(`Transaksi penjualan ${s.invoice_no} berhasil dicatat (batch ${batch.batchCode}).`, "success", undoAction);
      setSaleQtyKg("");
      setSaleDiscount("");
      setSaleBatchId("");
      reload(["sales", "batches", "movements"]);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      "rabbit-fresh-master-products.csv",
      ["SKU", "Produk", "Kategori", "Harga Jual (IDR)", "Pre-Order", "Status"],
      products.map((p) => [p.sku, p.name, p.category, p.sellingPrice, p.isPreOrder ? "Yes" : "No", p.status])
    );
    notify("Laporan CSV Master Produk diunduh.");
  };

  const handleExportSalesCsv = () => {
    downloadCsv(
      "rabbit-fresh-sales.csv",
      ["Tanggal", "Invoice", "Customer", "SKU", "Produk", "Batch", "Qty (kg)", "Harga/kg", "Diskon", "Revenue", "COGS", "Gross Profit"],
      sales.map((s) => {
        const rev = s.qtyKg * s.pricePerKg - (s.discount || 0);
        const cogs = s.qtyKg * s.unitCogs;
        return [s.date, s.invoice, s.customer, s.skuCode, s.skuName, s.batchCode, s.qtyKg, s.pricePerKg, s.discount, Math.round(rev), Math.round(cogs), Math.round(rev - cogs)];
      })
    );
    notify("Laporan CSV Penjualan diunduh.");
  };


  // --- Navigation Items ---
  const navItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Overview" },
    { id: "master-data", label: "Master Data", icon: Database, group: "Catalog & Rates" },
    { id: "procurement", label: "Procurement", icon: ShoppingCart, group: "Operations" },
    { id: "inventory", label: "Inventory & Batches", icon: Boxes, group: "Operations" },
    { id: "production", label: "Joint Cost & Reprocess", icon: Factory, group: "Costing Engine" },
    { id: "hpp-calculator", label: "Universal HPP & What-If", icon: Calculator, group: "Costing Engine" },
    { id: "sales-profit", label: "Sales & Profitability", icon: TrendingUp, group: "Finance" },
    { id: "reports", label: "Reports & Snapshots", icon: FileSpreadsheet, group: "Finance" },
    ...(isAdmin ? [{ id: "users", label: "Pengguna & Audit", icon: Users, group: "Admin" }] : []),
    // Modul aplikasi customer (bagian baru, di bawah Pengguna & Audit)
    ...ECO_NAV.map(({ id, label, icon, group }) => ({ id, label, icon, group })),
  ];

  // Filtered SKUs
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (!showArchived && p.status === "ARCHIVED") return false;
      if (skuCategory !== "ALL" && p.category !== skuCategory) return false;
      if (skuSearch.trim() !== "") {
        const q = skuSearch.toLowerCase();
        return p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
      }
      return true;
    });
  }, [products, showArchived, skuCategory, skuSearch]);

  // Dashboard Chart Data (dari data tersimpan, tanpa angka ilustrasi)
  const costingCompositionData = useMemo(() => {
    const o = inventorySummary.byOrigin;
    return [
      { name: "Own Production", value: Math.round(o.OWN_PRODUCTION || 0), color: "#EA580C" },
      { name: "Reprocessing / Mixed", value: Math.round((o.REPROCESSING || 0) + (o.MIXED || 0)), color: "#FB923C" },
      { name: "Trading", value: Math.round(o.TRADING || 0), color: "#334155" },
    ].filter((x) => x.value > 0);
  }, [inventorySummary]);
  const costingSourceCount = Object.values(inventorySummary.byOrigin).filter((v) => v > 0).length;

  const skuMarginChartData = useMemo(() => {
    const agg = {};
    batches.forEach((b) => {
      if (!b.productId) return;
      const r = (agg[b.productId] ||= { q: 0, v: 0 });
      r.q += b.qtyKg;
      r.v += b.qtyKg * b.unitCost;
    });
    return products
      .filter((p) => agg[p.id] && agg[p.id].q > 0)
      .slice(0, 12)
      .map((p) => ({ code: p.sku.replace("RF-", ""), hpp: Math.round(agg[p.id].v / agg[p.id].q), price: p.sellingPrice }));
  }, [products, batches]);

  const weightCheckResult = findRabbitTier(checkCategory, checkWeight);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827] flex flex-col lg:flex-row">
      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium transition-all ${
            toastMsg.tone === "error"
              ? "bg-red-50 text-red-800 border-red-200"
              : "bg-white text-[#111827] border-orange-200"
          }`}
        >
          {toastMsg.tone === "error" ? (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#EA580C] shrink-0" />
          )}
          <span>{toastMsg.msg}</span>
          {toastMsg.action && (
            <button
              type="button"
              onClick={() => { const a = toastMsg.action; setToastMsg(null); a.onClick(); }}
              className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF7ED] border border-orange-200 text-[#C2410C] text-xs font-semibold hover:bg-orange-100"
            >
              <Undo2 className="w-3.5 h-3.5" /> {toastMsg.action.label}
            </button>
          )}
        </div>
      )}

      {/* Mobile Header */}
      <div className="lg:hidden sticky top-0 z-30 bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src={logoMark} alt="Jabon" className="w-8 h-8 object-contain" />
          <div>
            <p className="text-sm font-bold leading-tight text-[#111827]">Rabbit Fresh</p>
            <p className="text-[11px] text-[#64748B]">Costing & Profitability</p>
          </div>
        </div>
        <button
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="p-2 rounded-lg border border-[#E2E8F0] text-[#334155] hover:bg-slate-50"
          aria-label="Toggle Menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Left Sidebar Navigation */}
      <aside
        className={`${
          mobileMenuOpen ? "block" : "hidden"
        } lg:block w-full lg:w-64 shrink-0 bg-white border-r border-[#E2E8F0] lg:sticky lg:top-0 lg:h-screen overflow-y-auto`}
      >
        <div className="p-5 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <img src={logoMark} alt="Jabon" className="w-9 h-9 object-contain" />
            <div>
              <h1 className="text-sm font-bold text-[#111827] tracking-tight">Rabbit Fresh</h1>
              <p className="text-[11px] text-[#64748B]">Costing & Profitability System</p>
            </div>
          </div>
          <div className="mt-3 px-2.5 py-1.5 rounded-lg bg-[#FFF7ED] border border-orange-200/80 text-[11px] text-[#9A3412] font-medium">
            PT Jabon Group Nusantara
          </div>
        </div>

        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#EA580C] text-white shadow-sm"
                    : "text-[#334155] hover:bg-slate-100"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? "text-white" : "text-[#64748B]"}`} />
                  {item.label}
                </span>
                {active && <ChevronRight className="w-3.5 h-3.5 text-orange-100" />}
              </button>
            );
          })}
        </nav>

        <div className="p-4 m-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B] space-y-1.5">
          <div className="font-semibold text-[#111827] flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-[#EA580C]" />
            Accounting Guardrail
          </div>
          <p>Moving Weighted Average & batch traceability active. Missing/unclassified values are flagged explicitly.</p>
        </div>

        <div className="mx-3 mb-4 p-3.5 rounded-xl border border-[#E2E8F0] text-[11px] space-y-2">
          <div>
            <div className="font-semibold text-[#111827] text-xs truncate">{staff.full_name || staff.email}</div>
            <div className="text-[#64748B] truncate">{ROLE_NAME[staff.role]} · {staff.email}</div>
          </div>
          <button
            onClick={() => supabase.auth.signOut()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E8F0] text-[#334155] font-semibold hover:bg-slate-50"
          >
            <LogOut className="w-3.5 h-3.5" /> Keluar
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1440px] mx-auto w-full">
        {/* Top Utility Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl sm:text-2xl font-bold text-[#111827] tracking-tight">
                {navItems.find((n) => n.id === activeNav)?.label || "System Overview"}
              </h2>
              {whatIfEnabled && (
                <StatusBadge type="orange">
                  <Sliders className="w-3 h-3" /> What-If Simulation Active
                </StatusBadge>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Integrated Inventory, Production Costing, Joint Cost Allocation, and Profitability Management
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap xl:flex-nowrap xl:shrink-0">
            <button
              onClick={goPrevious}
              disabled={!navBack.length}
              title={navBack.length ? `Kembali ke ${navItems.find((n) => n.id === navBack[navBack.length - 1])?.label || "halaman sebelumnya"}` : "Belum ada halaman sebelumnya"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border bg-white text-[#334155] border-[#E2E8F0] hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Sebelumnya
            </button>
            <button
              onClick={handleUndo}
              disabled={!history.length && !hiddenIds.size}
              title={hiddenIds.size ? "Batalkan penghapusan barusan (Ctrl+Z)" : history.length ? `Urungkan: ${history[history.length - 1].label} (Ctrl+Z)` : "Belum ada aksi untuk diurungkan"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border bg-white text-[#334155] border-[#E2E8F0] hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white"
            >
              <Undo2 className="w-3.5 h-3.5" /> Urungkan
              {history.length > 0 && (
                <span className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FFF7ED] text-[#C2410C] border border-orange-200 text-[10px] leading-[16px] text-center">
                  {history.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setWhatIfEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                whatIfEnabled
                  ? "bg-orange-50 text-[#EA580C] border-[#EA580C]"
                  : "bg-white text-[#334155] border-[#E2E8F0] hover:bg-slate-50"
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              {whatIfEnabled ? "Exit What-If Sandbox" : "What-If Sandbox"}
            </button>
            <button
              onClick={() => setActiveNav("hpp-calculator")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EA580C] text-white hover:bg-[#C2410C] transition shadow-sm"
            >
              <Calculator className="w-3.5 h-3.5" />
              HPP Calculator
            </button>
          </div>
        </header>

        {db.error && (
          <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" /> {db.error}
          </div>
        )}

        {/* What-If Sandbox Banner when enabled */}
        {whatIfEnabled && (
          <div className="mb-6 p-4 rounded-2xl bg-[#FFF7ED] border border-dashed border-[#EA580C] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#9A3412] uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#EA580C]" />
                In-Memory What-If Simulation Sandbox
              </div>
              <p className="text-xs text-[#7C2D12]">
                Perubahan simulasi hanya memengaruhi kalkulasi di layar ini—tidak menimpa harga master, stok aktual, atau snapshot historis kecuali disimpan eksplisit.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-medium text-[#111827]">
                <span>Shift Bahan Baku:</span>
                <input
                  type="range"
                  min="-25"
                  max="35"
                  step="1"
                  value={whatIfPriceShiftPct}
                  onChange={(e) => setWhatIfPriceShiftPct(Number(e.target.value))}
                  className="accent-[#EA580C] w-24"
                />
                <span className="font-bold text-[#EA580C] w-11">
                  {whatIfPriceShiftPct > 0 ? `+${whatIfPriceShiftPct}%` : `${whatIfPriceShiftPct}%`}
                </span>
              </label>
              <label className="flex items-center gap-1.5 font-medium text-[#111827]">
                <span>Packaging (Rp/kg):</span>
                <input type="number" value={whatIfPackagingRate} placeholder={String(masterPackagingRate)} onChange={(e) => setWhatIfPackagingRate(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-lg border border-orange-300 bg-white text-xs font-semibold"
                />
              </label>
              <button
                onClick={() => {
                  setWhatIfPriceShiftPct(0);
                  setWhatIfPackagingRate("");
                  setWhatIfSellingPriceOverride("");
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-orange-200 text-[#9A3412] font-semibold hover:bg-orange-100/60"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>
          </div>
        )}

        {/* =====================================================================
            1. DASHBOARD (SYSTEM OVERVIEW)
           ===================================================================== */}
        {activeNav === "dashboard" && (
          <div className="space-y-6">
            {/* Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#334155]">Dashboard Data View:</span>
                <button
                  onClick={() => setDashboardMode("overview")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    dashboardMode === "overview"
                      ? "bg-[#EA580C] text-white"
                      : "bg-slate-100 text-[#475569] hover:bg-slate-200"
                  }`}
                >
                  Semua Periode
                </button>
                <button
                  onClick={() => setDashboardMode("live")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    dashboardMode === "live"
                      ? "bg-[#EA580C] text-white"
                      : "bg-slate-100 text-[#475569] hover:bg-slate-200"
                  }`}
                >
                  Bulan Ini
                </button>
              </div>
              <StatusBadge type="actual">
                {dashboardMode === "overview" ? "Dihitung dari seluruh data tersimpan" : "Transaksi bulan berjalan"}
              </StatusBadge>
            </div>

            {/* 4 KPI Cards Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#64748B]">Total Revenue</span>
                  <StatusBadge type="actual">
                    {dashboardMode === "overview" ? "Semua periode" : "Bulan ini"}
                  </StatusBadge>
                </div>
                <div className="mt-3 text-2xl sm:text-3xl font-bold text-[#111827]">
                  {formatCompactIDR(dashSales.revenue)}
                </div>
                <p className="mt-1.5 text-xs text-[#64748B]">
                  {`Gross Profit: ${formatCompactIDR(dashSales.grossProfit)} (${dashSales.grossMarginPct.toFixed(1)}%)`}
                </p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#64748B]">Sales Volume</span>
                  <StatusBadge type="actual">
                    {dashboardMode === "overview" ? "Semua periode" : "Bulan ini"}
                  </StatusBadge>
                </div>
                <div className="mt-3 text-2xl sm:text-3xl font-bold text-[#111827]">
                  {formatQty(dashSales.volumeKg)}
                </div>
                <p className="mt-1.5 text-xs text-[#64748B]">
                  Total volume produk terjual (kg)
                </p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#64748B]">Active SKUs</span>
                  <StatusBadge type="orange">Product master</StatusBadge>
                </div>
                <div className="mt-3 text-2xl sm:text-3xl font-bold text-[#111827]">
                  {activeSkuCount}
                </div>
                <p className="mt-1.5 text-xs text-[#64748B]">
                  SKU berstatus aktif di master produk
                </p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#64748B]">Costing Sources</span>
                  <StatusBadge type="actual">Traceable</StatusBadge>
                </div>
                <div className="mt-3 text-2xl sm:text-3xl font-bold text-[#EA580C]">{costingSourceCount}</div>
                <p className="mt-1.5 text-xs text-[#64748B]">
                  Sumber biaya aktif di persediaan
                </p>
              </div>
            </div>

            {/* Two-Column Layout: ~65% Costing Overview & ~35% Quick Access */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left ~65% (8 cols) */}
              <div className="lg:col-span-8 bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#111827]">Costing Overview</h3>
                    <p className="text-xs text-[#64748B]">
                      Komposisi nilai persediaan aktif berdasarkan sumber biaya
                    </p>
                  </div>
                  <StatusBadge type="sample">
                    Stok / Batch Aktif
                  </StatusBadge>
                </div>

                {costingCompositionData.length === 0 ? (
                  <EmptyBox text="Belum ada stok. Grafik terisi otomatis setelah pembelian atau produksi dicatat." />
                ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={costingCompositionData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={3}
                        >
                          {costingCompositionData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val) => formatIDR(val)} />
                        <Legend wrapperStyle={{ fontSize: "12px" }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-3">
                    {costingCompositionData.map((item) => (
                      <div
                        key={item.name}
                        className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-3 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <div>
                            <div className="text-xs font-semibold text-[#111827]">{item.name}</div>
                            <div className="text-[11px] text-[#64748B]">
                              {item.name === "Own Production"
                                ? "Kelinci hidup & deboning"
                                : item.name.includes("Reprocessing")
                                ? "Grinding, repacking & raw mix"
                                : "Pembelian karkas/produk jadi"}
                            </div>
                          </div>
                        </div>
                        <div className="text-xs font-bold text-[#111827]">
                          {formatCompactIDR(item.value)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                )}
              </div>

              {/* Right ~35% (4 cols) — Quick Access */}
              <div className="lg:col-span-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">Quick Access</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Akses cepat ke modul inti operasional & costing
                  </p>

                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                    {[
                      {
                        title: "HPP Calculator",
                        desc: "Calculate product costs & Raw Mix",
                        icon: Calculator,
                        target: "hpp-calculator",
                        accent: true,
                      },
                      {
                        title: "Inventory",
                        desc: "Track stock and batches",
                        icon: Boxes,
                        target: "inventory",
                        accent: false,
                      },
                      {
                        title: "Production",
                        desc: "Manage production batches & joint cost",
                        icon: Factory,
                        target: "production",
                        accent: false,
                      },
                      {
                        title: "Profitability",
                        desc: "Analyze product margins & COGS",
                        icon: TrendingUp,
                        target: "sales-profit",
                        accent: false,
                      },
                    ].map((qa) => {
                      const QIcon = qa.icon;
                      return (
                        <button
                          key={qa.title}
                          onClick={() => setActiveNav(qa.target)}
                          className={`w-full text-left p-3.5 rounded-xl border transition flex items-center justify-between group ${
                            qa.accent
                              ? "bg-[#FFF7ED] border-orange-200 hover:border-[#EA580C]"
                              : "bg-[#F8FAFC] border-[#E2E8F0] hover:bg-white hover:border-orange-300"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                                qa.accent
                                  ? "bg-[#EA580C] text-white"
                                  : "bg-white border border-[#E2E8F0] text-[#334155]"
                              }`}
                            >
                              <QIcon className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-bold text-[#111827] group-hover:text-[#EA580C] transition">
                                {qa.title}
                              </div>
                              <div className="text-[11px] text-[#64748B]">{qa.desc}</div>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-[#64748B] group-hover:text-[#EA580C]" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Secondary Chart: HPP vs Selling Price by SKU */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0]">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    HPP vs Standard Selling Price by SKU (IDR/kg)
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Perbandingan HPP/kg rata-rata batch tersedia terhadap harga jual standar per SKU
                  </p>
                </div>
                <StatusBadge type="estimate">HPP rata-rata stok / Harga jual master</StatusBadge>
              </div>
              {skuMarginChartData.length === 0 ? (
                <EmptyBox text="Grafik muncul setelah ada stok yang terhubung ke SKU." />
              ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={skuMarginChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                    <Tooltip formatter={(val) => formatIDR(val)} />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="hpp" name="HPP / kg" fill="#334155" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="price" name="Selling Price / kg" fill="#EA580C" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              )}
            </div>
          </div>
        )}

        {/* =====================================================================
            2. MASTER DATA (18 SKUs, Purchase Prices, Costs & Yields)
           ===================================================================== */}
        {activeNav === "master-data" && (
          <fieldset disabled={!isAdmin} className="space-y-8 min-w-0">
            {!isAdmin && (
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#475569] flex items-center gap-2">
                <Info className="w-4 h-4 text-[#EA580C]" /> Mode lihat saja. Master data hanya dapat diubah oleh admin.
              </div>
            )}
            {/* A. Product Master / SKU (18 SKUs) */}
            <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-5">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Product Master / SKU ({products.length} SKU)
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Kelola SKU Rabbit Fresh, status pre-order, harga jual standar, dan arsip
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E2E8F0] bg-white hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                </div>
              </div>

              {/* Add SKU Inline Form */}
              <form
                onSubmit={handleAddSku}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"
              >
                <input
                  type="text"
                  placeholder="Kode SKU (e.g. RF-NEW-01)"
                  value={newSkuForm.sku}
                  onChange={(e) => setNewSkuForm({ ...newSkuForm, sku: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                />
                <input
                  type="text"
                  placeholder="Nama Produk"
                  value={newSkuForm.name}
                  onChange={(e) => setNewSkuForm({ ...newSkuForm, name: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs sm:col-span-2"
                />
                <select
                  value={newSkuForm.category}
                  onChange={(e) => setNewSkuForm({ ...newSkuForm, category: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                >
                  <option value="">Kategori…</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="Harga Jual (IDR)"
                  value={newSkuForm.sellingPrice}
                  onChange={(e) => setNewSkuForm({ ...newSkuForm, sellingPrice: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold hover:bg-[#C2410C]"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah SKU
                </button>
              </form>

              {/* Filter & Search Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-1 max-w-md relative">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3" />
                  <input
                    type="text"
                    placeholder="Cari kode SKU atau nama produk..."
                    value={skuSearch}
                    onChange={(e) => setSkuSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                  />
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <select
                    value={skuCategory}
                    onChange={(e) => setSkuCategory(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                  >
                    <option value="ALL">Semua Kategori</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#475569] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showArchived}
                      onChange={(e) => setShowArchived(e.target.checked)}
                      className="accent-[#EA580C]"
                    />
                    Tampilkan Arsip
                  </label>
                </div>
              </div>

              {/* Sticky Header Table */}
              <div className="overflow-x-auto max-h-[420px] border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#F8FAFC] z-10 border-b border-[#E2E8F0] text-[11px] uppercase text-[#475569]">
                    <tr>
                      <th className="py-3 px-3.5 font-semibold">No</th>
                      <th className="py-3 px-3.5 font-semibold">SKU Code</th>
                      <th className="py-3 px-3.5 font-semibold">Product Name</th>
                      <th className="py-3 px-3.5 font-semibold">Category</th>
                      <th className="py-3 px-3.5 font-semibold text-right">Selling Price</th>
                      <th className="py-3 px-3.5 font-semibold">Pre-Order</th>
                      <th className="py-3 px-3.5 font-semibold">Status</th>
                      <th className="py-3 px-3.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-xs">
                    {filteredProducts.length === 0 && <EmptyRow cols={8} text="Belum ada SKU. Tambahkan lewat form di atas." />}
                    {filteredProducts.map((p, idx) => {
                      const isEditing = editingSku === p.id;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3.5 text-[#64748B]">{idx + 1}</td>
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-[#111827]">
                            {p.sku}
                          </td>
                          <td className="py-2.5 px-3.5 font-medium text-[#111827]">{p.name}</td>
                          <td className="py-2.5 px-3.5">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[#334155] text-[11px]">
                              {p.category}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-semibold">
                            {isEditing ? (
                              <input
                                type="number"
                                value={p.sellingPrice}
                                onChange={(e) =>
                                  setProducts((prev) =>
                                    prev.map((item) =>
                                      item.id === p.id
                                        ? { ...item, sellingPrice: Number(e.target.value) || 0 }
                                        : item
                                    )
                                  )
                                }
                                className="w-28 px-2 py-1 border rounded text-right"
                              />
                            ) : (
                              `${formatIDR(p.sellingPrice)}/${p.uom}`
                            )}
                          </td>
                          <td className="py-2.5 px-3.5">
                            <button
                              onClick={() => handleTogglePreOrder(p.id)}
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                p.isPreOrder
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-slate-50 text-slate-600 border-slate-200"
                              }`}
                            >
                              {p.isPreOrder ? "Pre-Order" : "Regular"}
                            </button>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <StatusBadge type={p.status === "ACTIVE" ? "actual" : "sample"}>
                              {p.status}
                            </StatusBadge>
                          </td>
                          <td className="py-2.5 px-3.5 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              onClick={() => setEditingSku(isEditing ? null : p.id)}
                              className="p-1.5 rounded-lg border border-[#E2E8F0] hover:bg-slate-100 text-[#334155]"
                              title="Edit Harga Jual"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleToggleArchiveSku(p.id)}
                              className="p-1.5 rounded-lg border border-[#E2E8F0] hover:bg-slate-100 text-[#334155]"
                              title="Arsipkan / Aktifkan"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                onClick={() =>
                                  deleteRow("products", p.id, "products", `${p.sku} — ${p.name}`, {
                                    title: "Hapus SKU ini?",
                                    effects: [
                                      "Riwayat penjualan SKU ini tetap tersimpan",
                                      "Bila SKU masih punya batch stok, penghapusan ditolak — gunakan Arsip",
                                    ],
                                  })
                                }
                                className="p-1.5 rounded-lg border border-[#E2E8F0] hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-[#334155]"
                                title="Hapus SKU"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* B. Master Purchase Prices (Trading & Live Rabbit + Unclassified Weight Checker) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Trading Purchase Prices */}
              <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Trading Purchase Price Master
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Harga referensi pembelian trading yang dapat diedit (tidak menimpa transaksi historis)
                  </p>
                </div>
                <div className="overflow-x-auto max-h-80 border border-[#E2E8F0] rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#475569]">
                      <tr>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3">Code</th>
                        <th className="py-2.5 px-3 text-right">Purchase Price</th>
                        {isAdmin && <th className="py-2.5 px-2 w-8" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {tradingPrices.length === 0 && <EmptyRow cols={4} text="Belum ada harga trading." />}
                      {tradingPrices.map((tp) => (
                        <tr key={tp.id}>
                          <td className="py-2 px-3 font-medium">{tp.product}</td>
                          <td className="py-2 px-3 font-mono text-[#64748B]">{tp.code}</td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              value={tp.pricePerKg}
                              onChange={(e) =>
                                setTradingPrices((prev) =>
                                  prev.map((item) =>
                                    item.id === tp.id
                                      ? { ...item, pricePerKg: Number(e.target.value) || 0 }
                                      : item
                                  )
                                )
                              }
                              className="w-28 px-2 py-1 rounded border border-[#CBD5E1] text-right font-semibold"
                            />
                          </td>
                          {isAdmin && <td className="py-2 px-2"><DelBtn onClick={() => deleteRow("trading_prices", tp.id, "tradingPrices", `${tp.code} — ${tp.product}`)} /></td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {isAdmin && (
                  <QuickAdd
                    fields={[
                      { key: "code", label: "Code", placeholder: "RF-KRK-KA1", required: true, width: 110 },
                      { key: "product_name", label: "Product", placeholder: "Karkas KA1", required: true, wide: true },
                      { key: "role", label: "Jenis bahan", options: MATERIAL_ROLES, default: "CARCASS", width: 110 },
                      { key: "product_id", label: "Masuk stok sebagai SKU", options: skuOptions, width: 150 },
                      { key: "price_per_kg", label: "Harga / kg", type: "number", required: true, width: 100 },
                    ]}
                    onSubmit={(v) =>
                      insertRow("trading_prices", { ...v, code: v.code.trim().toUpperCase(), product_name: v.product_name.trim(),
                        product_id: v.product_id || null, price_per_kg: Number(v.price_per_kg) || 0 }, "tradingPrices")
                    }
                  />
                )}
              </section>

              {/* Live Rabbit Tiers & Unclassified Weight Checker */}
              <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Live Rabbit Purchase Price Tiers
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Kategori Pedaging, Lokal, dan Hybrid berdasarkan bobot kelinci hidup
                  </p>
                </div>

                {/* Interactive Weight Tier Checker */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                  <div className="text-xs font-semibold text-[#111827] flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-[#EA580C]" />
                    Weight Tier & Unclassified Warning Checker
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={checkCategory}
                      onChange={(e) => setCheckCategory(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                    >
                      <option value="PEDAGING">Pedaging</option>
                      <option value="LOKAL">Lokal</option>
                      <option value="HYBRID">Hybrid</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      value={checkWeight}
                      onChange={(e) => setCheckWeight(e.target.value)}
                      placeholder="Bobot (kg)"
                      className="w-28 px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                    />
                  </div>
                  {weightCheckResult.empty ? (
                    <div className="text-[11px] text-[#64748B]">Masukkan bobot untuk mengecek tier harga.</div>
                  ) : weightCheckResult.warning ? (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{weightCheckResult.warning}</span>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between">
                      <span>
                        Tier: <strong>{weightCheckResult.matched.label}</strong> ({weightCheckResult.matched.category})
                      </span>
                      <span className="font-bold">
                        {formatIDR(weightCheckResult.matched.pricePerKg)}/kg
                      </span>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto max-h-52 border border-[#E2E8F0] rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#475569]">
                      <tr>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3">Weight Range</th>
                        <th className="py-2 px-3 text-right">IDR / kg</th>
                        {isAdmin && <th className="py-2 px-2 w-8" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {rabbitTiers.length === 0 && <EmptyRow cols={4} text="Belum ada tier harga kelinci hidup." />}
                      {rabbitTiers.map((rt) => (
                        <tr key={rt.id}>
                          <td className="py-1.5 px-3 font-semibold">{rt.category}</td>
                          <td className="py-1.5 px-3 text-[#475569]">{rt.label}</td>
                          <td className="py-1.5 px-3 text-right">
                            <input
                              type="number"
                              value={rt.pricePerKg}
                              onChange={(e) =>
                                setRabbitTiers((prev) =>
                                  prev.map((item) =>
                                    item.id === rt.id
                                      ? { ...item, pricePerKg: Number(e.target.value) || 0 }
                                      : item
                                  )
                                )
                              }
                              className="w-24 px-2 py-1 rounded border border-[#CBD5E1] text-right font-semibold"
                            />
                          </td>
                          {isAdmin && <td className="py-1.5 px-2"><DelBtn onClick={() => deleteRow("rabbit_tiers", rt.id, "rabbitTiers", `tier ${rt.category} ${rt.label}`)} /></td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {isAdmin && (
                  <QuickAdd
                    fields={[
                      { key: "category", label: "Category", options: RABBIT_CATS, default: "PEDAGING", width: 105 },
                      { key: "min_kg", label: "Min (kg)", type: "number", required: true, width: 75 },
                      { key: "max_kg", label: "Max (kg)", type: "number", required: true, width: 75 },
                      { key: "label", label: "Label", placeholder: "1,9–2,3 kg", wide: true },
                      { key: "price_per_kg", label: "IDR / kg", type: "number", required: true, width: 90 },
                    ]}
                    onSubmit={(v) => {
                      if (Number(v.max_kg) < Number(v.min_kg)) { notify("Bobot max harus ≥ bobot min.", "error"); return false; }
                      return insertRow("rabbit_tiers", { ...v, min_kg: Number(v.min_kg), max_kg: Number(v.max_kg), label: v.label.trim(),
                        price_per_kg: Number(v.price_per_kg) || 0 }, "rabbitTiers");
                    }}
                  />
                )}
              </section>
            </div>

            {/* C. Processing Costs, Monthly Fixed Overhead & Yield Assumptions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Direct Costs & Monthly Fixed Overhead */}
              <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-[#111827]">
                      Processing & Fixed Overhead Master
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      Biaya langsung dipisahkan dari overhead bulanan tetap
                    </p>
                  </div>
                  <StatusBadge type="orange">
                    Fixed Overhead: {formatIDR(totalFixedOverhead)}/bln
                  </StatusBadge>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#334155] uppercase tracking-wider">
                    Direct Processing & Packaging
                  </div>
                  {directCosts.map((dc) => (
                    <div
                      key={dc.id}
                      className="flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#111827]">{dc.name}</div>
                        <div className="text-[11px] text-[#64748B]">{dc.basis}</div>
                      </div>
                      <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={dc.amount}
                        onChange={(e) =>
                          setDirectCosts((prev) =>
                            prev.map((item) =>
                              item.id === dc.id
                                ? { ...item, amount: Number(e.target.value) || 0 }
                                : item
                            )
                          )
                        }
                        className="w-28 px-2.5 py-1 rounded-lg border border-[#CBD5E1] bg-white text-right font-semibold"
                      />
                      {isAdmin && <DelBtn onClick={() => deleteRow("direct_costs", dc.id, "directCosts", dc.name)} />}
                      </div>
                    </div>
                  ))}
                  {directCosts.length === 0 && <EmptyBox text="Belum ada biaya proses." />}
                  {isAdmin && (
                    <QuickAdd
                      fields={[
                        { key: "name", label: "Nama biaya", placeholder: "Packaging", required: true, wide: true },
                        { key: "amount", label: "IDR", type: "number", required: true, width: 90 },
                        { key: "basis", label: "Basis", options: COST_BASIS, default: "PER_KG_OUTPUT", width: 140 },
                        { key: "note", label: "Catatan", width: 120 },
                      ]}
                      onSubmit={(v) => insertRow("direct_costs", { ...v, name: v.name.trim(), amount: Number(v.amount) || 0, note: v.note.trim() }, "directCosts")}
                    />
                  )}
                  <p className="text-[11px] text-[#64748B]">
                    Tips: biaya bernama "Packaging/Kemasan" dan "Meat grinding/Giling daging" otomatis dipakai di Raw Mix Builder.
                  </p>
                </div>

                <div className="space-y-2 pt-2">
                  <div className="text-xs font-bold text-[#334155] uppercase tracking-wider">
                    Monthly Fixed Overhead (Total: {formatIDR(totalFixedOverhead)})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {fixedOverhead.map((fo) => (
                      <div
                        key={fo.id}
                        className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#E2E8F0]"
                      >
                        <span className="text-[#334155] truncate pr-2 flex-1">{fo.name}</span>
                        <input
                          type="number"
                          value={fo.amount}
                          onChange={(e) =>
                            setFixedOverhead((prev) =>
                              prev.map((item) =>
                                item.id === fo.id
                                  ? { ...item, amount: Number(e.target.value) || 0 }
                                  : item
                              )
                            )
                          }
                          className="w-24 px-2 py-1 rounded border border-[#CBD5E1] text-right font-medium"
                        />
                        {isAdmin && <DelBtn onClick={() => deleteRow("overhead_costs", fo.id, "overheads", fo.name)} />}
                      </div>
                    ))}
                  </div>
                  {fixedOverhead.length === 0 && <EmptyBox text="Belum ada overhead bulanan." />}
                  {isAdmin && (
                    <QuickAdd
                      fields={[
                        { key: "name", label: "Nama overhead", placeholder: "Production facility rent", required: true, wide: true },
                        { key: "amount", label: "IDR / bulan", type: "number", required: true, width: 110 },
                      ]}
                      onSubmit={(v) => insertRow("overhead_costs", { name: v.name.trim(), amount: Number(v.amount) || 0 }, "overheads")}
                    />
                  )}
                </div>
              </section>

              {/* Yield Assumptions */}
              <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#111827]">
                      Production Yield Parameters
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      Asumsi awal ditandai jelas sampai hasil aktual terverifikasi diinput
                    </p>
                  </div>
                  <StatusBadge type="estimate">Asumsi / Yield Est.</StatusBadge>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="font-bold text-[#334155] uppercase tracking-wider">
                    Live Rabbit to Carcass (%)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {yields.liveToCarcass.map((y) => (
                      <div
                        key={y.id}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-medium truncate" title={y.isSellable ? `Est. ${formatIDR(y.estMarketPrice)}/kg` : "Non-sellable"}>{y.name}</span>
                          <StatusBadge type={y.isActual ? "actual" : "estimate"}>
                            {y.isActual ? "Actual" : "Est."}
                          </StatusBadge>
                        </div>
                        <input
                          type="number"
                          step="0.1"
                          value={y.pct}
                          onChange={(e) =>
                            setYields((prev) => ({
                              ...prev,
                              liveToCarcass: prev.liveToCarcass.map((item) =>
                                item.id === y.id
                                  ? { ...item, pct: Number(e.target.value) || 0 }
                                  : item
                              ),
                            }))
                          }
                          className="w-16 px-2 py-1 rounded border border-[#CBD5E1] bg-white text-right font-semibold ml-2"
                        />
                        {isAdmin && <DelBtn onClick={() => deleteRow("yield_params", y.id, "yields", `yield ${y.name}`)} />}
                      </div>
                    ))}
                  </div>
                  {yields.liveToCarcass.length === 0 && <EmptyBox text="Belum ada parameter yield potong." />}
                  {isAdmin && <QuickAdd fields={yieldFields(true)} onSubmit={(v) => addYield("LIVE_TO_CARCASS", v)} />}

                  <div className="font-bold text-[#334155] uppercase tracking-wider pt-2">
                    Carcass Deboning (%)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {yields.carcassDeboning.map((d) => (
                      <div
                        key={d.id}
                        className="p-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between"
                      >
                        <span className="font-medium">{d.name}</span>
                        <span className="flex items-center gap-1">
                          <span className="font-bold text-[#EA580C]">{d.pct}%</span>
                          {isAdmin && <DelBtn onClick={() => deleteRow("yield_params", d.id, "yields", `yield ${d.name}`)} />}
                        </span>
                      </div>
                    ))}
                  </div>
                  {yields.carcassDeboning.length === 0 && <EmptyBox text="Belum ada parameter deboning." />}
                  {isAdmin && <QuickAdd fields={yieldFields(true)} onSubmit={(v) => addYield("CARCASS_DEBONING", v)} />}

                  <div className="font-bold text-[#334155] uppercase tracking-wider pt-2">
                    Bone Distribution (%)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {yields.boneDistribution.map((b) => (
                      <div
                        key={b.id}
                        className="p-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between"
                      >
                        <span className="font-medium">{b.name}</span>
                        <span className="flex items-center gap-1">
                          <span className="font-bold text-[#334155]">{b.pct}%</span>
                          {isAdmin && <DelBtn onClick={() => deleteRow("yield_params", b.id, "yields", `yield ${b.name}`)} />}
                        </span>
                      </div>
                    ))}
                  </div>
                  {yields.boneDistribution.length === 0 && <EmptyBox text="Belum ada distribusi tulang." />}
                  {isAdmin && <QuickAdd fields={yieldFields(false)} onSubmit={(v) => addYield("BONE_DISTRIBUTION", v)} />}
                </div>
              </section>
            </div>
          </fieldset>
        )}

        {/* =====================================================================
            3. PROCUREMENT & 4. INVENTORY & BATCHES
           ===================================================================== */}
        {(activeNav === "procurement" || activeNav === "inventory") && (
          <div className="space-y-6">
            {/* Procurement Recorder */}
            <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Record Purchase Transaction & Generate Batch ID
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Setiap pembelian membuat Batch ID unik dengan pelacakan asal TRADING atau OWN_PRODUCTION
                  </p>
                </div>
                <StatusBadge type="orange">Unique Batch Traceability</StatusBadge>
              </div>

              <form onSubmit={handleRecordPurchase} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Purchase Source
                  </label>
                  <select
                    value={procSource}
                    onChange={(e) => setProcSource(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white font-medium"
                  >
                    <option value="TRADING">TRADING</option>
                    <option value="OWN_PRODUCTION">OWN_PRODUCTION (Live Rabbit)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Supplier
                  </label>
                  <input
                    type="text"
                    value={procSupplier}
                    onChange={(e) => setProcSupplier(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                  />
                </div>

                {procSource === "TRADING" ? (
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      Trading Product
                    </label>
                    <select
                      value={procItemId}
                      onChange={(e) => setProcItemId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                    >
                      {tradingPrices.length === 0 && <option value="">Belum ada harga trading — isi di Master Data</option>}
                      {tradingPrices.map((tp) => (
                        <option key={tp.id} value={tp.id}>
                          {tp.code} — {tp.product} ({formatIDR(tp.pricePerKg)}/kg)
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Rabbit Category
                      </label>
                      <select
                        value={procRabbitCat}
                        onChange={(e) => setProcRabbitCat(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                      >
                        <option value="PEDAGING">PEDAGING</option>
                        <option value="LOKAL">LOKAL</option>
                        <option value="HYBRID">HYBRID</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Avg Weight (kg)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={procRabbitWeight}
                        onChange={(e) => setProcRabbitWeight(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Head Count (ekor)
                      </label>
                      <input
                        type="number"
                        step="1"
                        value={procHeadCount}
                        onChange={(e) => setProcHeadCount(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Total Quantity (kg){procSource !== "TRADING" && " (kosong = bobot × ekor)"}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={procQtyKg}
                    onChange={(e) => setProcQtyKg(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Extra Cost (IDR, ongkir dll.)
                  </label>
                  <input
                    type="number"
                    value={procExtraCost}
                    onChange={(e) => setProcExtraCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={busy || !canWrite}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold hover:bg-[#C2410C] disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" /> Simpan Batch
                  </button>
                </div>
              </form>
            </section>

            {/* Inventory Batches & Stock Valuation */}
            <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Inventory Batches & Source Traceability
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Total Stok: <strong>{formatQty(inventorySummary.totalKg)}</strong> · Nilai Persediaan:{" "}
                    <strong>{formatIDR(inventorySummary.totalValue)}</strong>
                  </p>
                </div>
                <StatusBadge type="actual">MWA Valuation / FIFO Picking</StatusBadge>
              </div>

              <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#475569]">
                    <tr>
                      <th className="py-3 px-3.5">Batch ID</th>
                      <th className="py-3 px-3.5">Material / SKU</th>
                      <th className="py-3 px-3.5">Origin</th>
                      <th className="py-3 px-3.5">Supplier / Unit</th>
                      <th className="py-3 px-3.5 text-right">Qty Available</th>
                      <th className="py-3 px-3.5 text-right">Unit Cost</th>
                      <th className="py-3 px-3.5 text-right">Batch Value</th>
                      <th className="py-3 px-3.5">Data Status</th>
                      {isAdmin && <th className="py-3 px-2"></th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {batches.length === 0 && <EmptyRow cols={isAdmin ? 9 : 8} text="Belum ada batch. Catat pembelian di atas." />}
                    {batches.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3.5 font-mono font-semibold text-[#EA580C]">
                          {b.batchCode}
                        </td>
                        <td className="py-2.5 px-3.5 font-medium">
                          {b.materialName} <span className="text-[#64748B]">({b.skuCode})</span>
                        </td>
                        <td className="py-2.5 px-3.5">
                          <StatusBadge type={b.origin === "TRADING" ? "sample" : "orange"}>
                            {b.origin}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 px-3.5 text-[#475569]">{b.supplier}</td>
                        <td className="py-2.5 px-3.5 text-right font-semibold">
                          {formatQty(b.qtyKg)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right">{formatIDR(b.unitCost)}/kg</td>
                        <td className="py-2.5 px-3.5 text-right font-bold">
                          {formatIDR(b.qtyKg * b.unitCost)}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <StatusBadge type={b.isEstimate ? "estimate" : "actual"}>
                            {b.isEstimate ? "Asumsi / Yield Est." : "Actual Batch"}
                          </StatusBadge>
                        </td>
                        {isAdmin && <td className="py-2.5 px-2 text-right"><DelBtn onClick={() => handleDeleteBatch(b)} /></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Stock Movement Log */}
            <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
              <h3 className="text-sm font-bold text-[#111827]">Stock Movement Log</h3>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#475569]">
                    <tr>
                      <th className="py-2.5 px-3.5">Date</th>
                      <th className="py-2.5 px-3.5">Batch ID</th>
                      <th className="py-2.5 px-3.5">Type</th>
                      <th className="py-2.5 px-3.5">Origin</th>
                      <th className="py-2.5 px-3.5 text-right">Delta Qty</th>
                      <th className="py-2.5 px-3.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {movements.length === 0 && <EmptyRow cols={6} text="Belum ada mutasi stok." />}
                    {movements.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 px-3.5 text-[#64748B]">{m.date}</td>
                        <td className="py-2 px-3.5 font-mono">{m.batchCode}</td>
                        <td className="py-2 px-3.5 font-semibold">{m.type}</td>
                        <td className="py-2 px-3.5">{m.origin}</td>
                        <td className={`py-2 px-3.5 text-right font-bold ${m.deltaKg < 0 ? "text-red-700" : "text-emerald-700"}`}>
                          {m.deltaKg > 0 ? "+" : ""}{formatQty(m.deltaKg)}
                        </td>
                        <td className="py-2 px-3.5 text-[#475569]">{m.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* =====================================================================
            5. PRODUCTION: JOINT COST ALLOCATION & REPROCESSING / RAW MIX (115 KG)
           ===================================================================== */}
        {activeNav === "production" && (
          <div className="space-y-8">
            {/* Joint Cost Allocation Engine */}
            <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-5">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Joint Cost Allocation Engine ({jointModule === "DEBONING" ? "Carcass Deboning" : "Live Rabbit Slaughtering"})
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Alokasi biaya gabungan berbasis Relative Sales Value / NRV (non-sellable/process loss bernilai Rp0) atau Physical Quantity
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setJointAllocationMode("NRV")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                      jointAllocationMode === "NRV"
                        ? "bg-[#EA580C] text-white border-[#EA580C]"
                        : "bg-white text-[#334155] border-[#E2E8F0]"
                    }`}
                  >
                    Relative Sales Value (NRV)
                  </button>
                  <button
                    onClick={() => setJointAllocationMode("PHYSICAL")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                      jointAllocationMode === "PHYSICAL"
                        ? "bg-[#EA580C] text-white border-[#EA580C]"
                        : "bg-white text-[#334155] border-[#E2E8F0]"
                    }`}
                  >
                    Physical Qty (Comparison)
                  </button>
                </div>
              </div>

              {/* Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Process</label>
                  <select
                    value={jointModule}
                    onChange={(e) => {
                      setJointModule(e.target.value);
                      setJointBatchId("");
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                  >
                    <option value="SLAUGHTER">Live Rabbit Slaughtering</option>
                    <option value="DEBONING">Carcass Deboning</option>
                  </select>
                </div>
                <div className="lg:col-span-3">
                  <label className="block font-semibold text-[#475569] mb-1">
                    {jointModule === "DEBONING" ? "Carcass Batch (stok)" : "Live Rabbit Batch (stok, opsional)"}
                  </label>
                  <select
                    value={jointBatchId}
                    onChange={(e) => setJointBatchId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                  >
                    <option value="">
                      {jointCandidates.length ? "— Simulasi tanpa batch —" : "Belum ada stok batch untuk proses ini"}
                    </option>
                    {jointCandidates.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchCode} · {b.materialName} · {formatIDR(b.unitCost)}/kg (Avl: {formatQty(b.qtyKg)})
                      </option>
                    ))}
                  </select>
                </div>

                {jointModule === "DEBONING" ? (
                  <div>
                    <label className="block font-semibold text-[#475569] mb-1">Carcass Weight (kg)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={deboneKg}
                      onChange={(e) => setDeboneKg(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block font-semibold text-[#475569] mb-1">Rabbit Category</label>
                      <select
                        value={slaughterCat}
                        onChange={(e) => setSlaughterCat(e.target.value)}
                        disabled={!!jointBatch}
                        className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white disabled:bg-slate-100"
                      >
                        <option value="PEDAGING">PEDAGING</option>
                        <option value="LOKAL">LOKAL</option>
                        <option value="HYBRID">HYBRID</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#475569] mb-1">Avg Live Weight (kg)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={slaughterAvgWeight}
                        onChange={(e) => setSlaughterAvgWeight(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#475569] mb-1">Number of Rabbits</label>
                      <input
                        type="number"
                        value={slaughterHeads}
                        onChange={(e) => setSlaughterHeads(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Direct Process Cost (IDR)</label>
                  <input
                    type="number"
                    value={slaughterExtraCost}
                    onChange={(e) => setSlaughterExtraCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                  />
                </div>
              </div>


              {jointCostCalc.tierLookup.warning && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{jointCostCalc.tierLookup.warning}</span>
                </div>
              )}

              {/* Reconciliation Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl border border-[#E2E8F0]">
                  <span className="text-[#64748B]">{jointCostCalc.debone ? "Total Carcass Weight" : "Total Live Weight"}</span>
                  <div className="text-lg font-bold text-[#111827] mt-0.5">
                    {formatQty(jointCostCalc.totalLiveKg)}{!jointCostCalc.debone && ` (${jointCostCalc.heads} ekor)`}
                  </div>
                  <span className="text-[11px] text-[#64748B]">
                    Mass Balance Diff: {jointCostCalc.massBalanceDiffKg.toFixed(2)} kg
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-[#E2E8F0]">
                  <span className="text-[#64748B]">Total Joint Cost</span>
                  <div className="text-lg font-bold text-[#EA580C] mt-0.5">
                    {formatIDR(jointCostCalc.totalJointCost)}
                  </div>
                  <span className="text-[11px] text-[#64748B]">
                    Rate: {formatIDR(jointCostCalc.effectivePricePerKg)}/kg {jointCostCalc.debone ? "karkas" : "live"}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-[#E2E8F0]">
                  <span className="text-[#64748B]">Reconciled Allocated Sum</span>
                  <div className="text-lg font-bold text-emerald-700 mt-0.5">
                    {formatIDR(jointCostCalc.sumAllocated)}
                  </div>
                  <span className="text-[11px] text-emerald-700">Reconciled with Total Joint Cost</span>
                </div>
              </div>

              {/* Joint Allocation Output Table */}
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#475569]">
                    <tr>
                      <th className="py-2.5 px-3.5">Output</th>
                      <th className="py-2.5 px-3.5 text-right">Yield %</th>
                      <th className="py-2.5 px-3.5 text-right">Output Qty</th>
                      <th className="py-2.5 px-3.5 text-right">Share %</th>
                      <th className="py-2.5 px-3.5 text-right">Allocated Cost</th>
                      <th className="py-2.5 px-3.5 text-right">Cost / kg</th>
                      <th className="py-2.5 px-3.5">Flag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {jointCostCalc.allocatedRows.length === 0 && (
                      <EmptyRow cols={7} text="Isi parameter yield di Master Data terlebih dahulu." />
                    )}
                    {jointCostCalc.allocatedRows.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 px-3.5 font-semibold">{row.name}</td>
                        <td className="py-2.5 px-3.5 text-right">{row.pct}%</td>
                        <td className="py-2.5 px-3.5 text-right">{formatQty(row.qtyKg)}</td>
                        <td className="py-2.5 px-3.5 text-right font-medium">
                          {row.sharePct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-bold">
                          {formatIDR(row.allocatedCost)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right text-[#EA580C] font-semibold">
                          {row.isNonSellable ? "Rp0 (Non-sellable)" : `${formatIDR(row.costPerKg)}/kg`}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <StatusBadge type={row.isNonSellable ? "sample" : row.isActual ? "actual" : "estimate"}>
                            {row.isNonSellable ? "Rp0 Rel. Value" : row.isActual ? "Actual Yield" : "Asumsi / Yield Est."}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl bg-[#FFF7ED] border border-orange-200 text-xs">
                <span className="text-[#7C2D12]">
                  {jointBatch
                    ? `Posting akan memakai ${formatQty(jointCostCalc.totalLiveKg)} dari batch ${jointBatch.batchCode} dan membuat batch baru untuk setiap output yang dijual.`
                    : "Pilih batch stok di atas untuk memposting hasil proses ke inventori. Tanpa batch, modul ini berfungsi sebagai simulasi."}
                </span>
                <button
                  onClick={handlePostJoint}
                  disabled={!jointBatch || busy || !canWrite}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#C2410C] disabled:opacity-50 shrink-0"
                >
                  <Factory className="w-3.5 h-3.5" /> Posting Hasil ke Stok
                </button>
              </div>
            </section>

            {/* Reprocessing / Raw Mix Module */}
            <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-5">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Reprocessing & Transformation — Raw Mix Builder
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {`Komposisi ${meatPct}% Meat (${formatQty(rawMixCalc.meatKg)}), ${organPct}% Liver/Kidney (${formatQty(rawMixCalc.organKg)}), ${fatPct}% Fat (${formatQty(rawMixCalc.fatKg)}) + Packaging ${formatIDR(rawMixCalc.pkgRate)}/kg (${formatIDR(rawMixCalc.packagingCost)})`}
                  </p>
                </div>
                <StatusBadge type={Math.abs(rawMixCalc.pctSum - 100) < 0.01 ? "actual" : "warning"}>
                  Composition Total: {rawMixCalc.pctSum}%
                </StatusBadge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Output SKU</label>
                  <select
                    value={hppSkuCode}
                    onChange={(e) => setHppSkuCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white"
                  >
                    <option value="">Pilih SKU…</option>
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.sku}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">
                    Total Output Target (kg)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={mixTotalKg}
                    onChange={(e) => setMixTotalKg(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Meat %</label>
                  <input
                    type="number"
                    value={meatPct}
                    onChange={(e) => setMeatPct(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Liver/Kidney %</label>
                  <input
                    type="number"
                    value={organPct}
                    onChange={(e) => setOrganPct(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Fat %</label>
                  <input
                    type="number"
                    value={fatPct}
                    onChange={(e) => setFatPct(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1]"
                  />
                </div>
              </div>

              {/* Independent Batch Source Selection per Ingredient */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#111827]">1. Meat ({formatQty(rawMixCalc.meatKg)})</span>
                    <span className="font-bold text-[#EA580C]">{formatIDR(rawMixCalc.meatCost)}</span>
                  </div>
                  <select
                    value={selectedMeatBatchId}
                    onChange={(e) => setSelectedMeatBatchId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                  >
                    <option value="">Pilih batch…</option>
                      {mixBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                        {b.batchCode} · {b.origin} · {formatIDR(b.unitCost)}/kg (Avl: {formatQty(b.qtyKg)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#111827]">
                      2. Liver/Kidney ({formatQty(rawMixCalc.organKg)})
                    </span>
                    <span className="font-bold text-[#EA580C]">{formatIDR(rawMixCalc.organCost)}</span>
                  </div>
                  <select
                    value={selectedOrganBatchId}
                    onChange={(e) => setSelectedOrganBatchId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                  >
                    <option value="">Pilih batch…</option>
                      {mixBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                        {b.batchCode} · {b.origin} · {formatIDR(b.unitCost)}/kg (Avl: {formatQty(b.qtyKg)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#111827]">3. Fat ({formatQty(rawMixCalc.fatKg)})</span>
                    <span className="font-bold text-[#EA580C]">{formatIDR(rawMixCalc.fatCost)}</span>
                  </div>
                  <select
                    value={selectedFatBatchId}
                    onChange={(e) => setSelectedFatBatchId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#CBD5E1] bg-white"
                  >
                    <option value="">Pilih batch…</option>
                      {mixBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                        {b.batchCode} · {b.origin} · {formatIDR(b.unitCost)}/kg (Avl: {formatQty(b.qtyKg)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Cost Toggles & Summary */}
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 p-4 rounded-xl bg-[#FFF7ED] border border-orange-200 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeGrindingCost}
                      onChange={(e) => setIncludeGrindingCost(e.target.checked)}
                      className="accent-[#EA580C]"
                    />
                    Include Meat Grinding ({formatIDR(rawMixCalc.grindingCost)})
                  </label>
                  <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePackagingCost}
                      onChange={(e) => setIncludePackagingCost(e.target.checked)}
                      className="accent-[#EA580C]"
                    />
                    Include Packaging ({formatIDR(rawMixCalc.packagingCost)})
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <span className="text-[#64748B]">Total HPP: </span>
                    <strong className="text-sm text-[#111827]">{formatIDR(rawMixCalc.totalHpp)}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B]">HPP/kg: </span>
                    <strong className="text-sm text-[#EA580C]">
                      {formatIDR(rawMixCalc.hppPerKg)}/kg
                    </strong>
                  </div>
                  <button
                    onClick={handleExecuteRawMixBatch}
                    disabled={busy || !canWrite}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#C2410C] disabled:opacity-50"
                  >
                    <Layers className="w-3.5 h-3.5" /> Proses & Buat Batch
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* =====================================================================
            6. UNIVERSAL HPP CALCULATOR & TRACEABILITY DRAWER TRIGGER
           ===================================================================== */}
        {activeNav === "hpp-calculator" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Config (7 cols) */}
            <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] space-y-5">
              <div>
                <h3 className="text-base font-bold text-[#111827]">Universal HPP Calculator</h3>
                <p className="text-xs text-[#64748B]">
                  Hitung HPP lintas skenario Trading, Own Production, Reprocessing, maupun Mixed Sources
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Scenario</label>
                  <select
                    value={hppScenario}
                    onChange={(e) => setHppScenario(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white font-medium"
                  >
                    <option value="MIXED_SOURCE">5. Mixed-Source Finished Product</option>
                    <option value="TRADING_FINISHED">1. Trading Finished Product</option>
                    <option value="TRADING_PROCESSED">2. Trading Raw Material Processed</option>
                    <option value="OWN_LIVE_RABBIT">3. Own Production (Live Rabbit)</option>
                    <option value="OWN_CARCASS">4. Own Production (Carcass Deboning)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Target SKU</label>
                  <select
                    value={hppSkuCode}
                    onChange={(e) => setHppSkuCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white"
                  >
                    <option value="">Pilih SKU…</option>
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.sku}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#475569] mb-1">
                    Production / Calculation Qty (kg)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={mixTotalKg}
                    onChange={(e) => setMixTotalKg(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#475569] mb-1">
                    Selling Price Override (IDR/kg, optional)
                  </label>
                  <input
                    type="number"
                    placeholder={`Default: ${formatIDR(rawMixCalc.targetSku?.sellingPrice || 0)}`}
                    value={whatIfSellingPriceOverride}
                    onChange={(e) => {
                      setWhatIfEnabled(true);
                      setWhatIfSellingPriceOverride(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white"
                  />
                </div>
              </div>

              {/* Ingredient Batch Breakdown */}
              <div className="space-y-2.5 text-xs">
                <div className="font-bold text-[#334155]">Komponen & Batch Sumber Terpilih</div>
                {[
                  {
                    name: `Meat (${meatPct}% — ${formatQty(rawMixCalc.meatKg)})`,
                    batch: rawMixCalc.meatBatch,
                    cost: rawMixCalc.meatCost,
                    setter: setSelectedMeatBatchId,
                  },
                  {
                    name: `Liver/Kidney (${organPct}% — ${formatQty(rawMixCalc.organKg)})`,
                    batch: rawMixCalc.organBatch,
                    cost: rawMixCalc.organCost,
                    setter: setSelectedOrganBatchId,
                  },
                  {
                    name: `Fat (${fatPct}% — ${formatQty(rawMixCalc.fatKg)})`,
                    batch: rawMixCalc.fatBatch,
                    cost: rawMixCalc.fatCost,
                    setter: setSelectedFatBatchId,
                  },
                ].map((comp, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-[#111827]">{comp.name}</div>
                      <div className="text-[11px] text-[#64748B]">
                        Batch: <span className="font-mono">{comp.batch?.batchCode}</span> ·{" "}
                        {comp.batch?.origin}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={comp.batch?.id || ""}
                        onChange={(e) => comp.setter(e.target.value)}
                        className="px-2 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-[11px]"
                      >
                        <option value="">Pilih batch…</option>
                      {mixBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                            {b.batchCode} ({formatIDR(b.unitCost)}/kg)
                          </option>
                        ))}
                      </select>
                      <span className="font-bold text-[#111827] w-24 text-right">
                        {formatIDR(comp.cost)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Summary & Actions (5 cols) */}
            <div className="lg:col-span-5 bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">
                    Calculated HPP Output
                  </span>
                  <StatusBadge type={whatIfEnabled ? "orange" : "actual"}>
                    {whatIfEnabled ? "What-If Simulation" : "Live Costing"}
                  </StatusBadge>
                </div>

                <div className="p-4 rounded-2xl bg-[#FFF7ED] border border-orange-200">
                  <div className="text-xs text-[#7C2D12]">Total HPP ({formatQty(rawMixCalc.total)})</div>
                  <div className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1">
                    {formatIDR(rawMixCalc.totalHpp)}
                  </div>
                  <div className="mt-2 pt-2 border-t border-orange-200/80 flex items-center justify-between text-xs">
                    <span className="text-[#7C2D12]">HPP per kg</span>
                    <span className="text-base font-bold text-[#EA580C]">
                      {formatIDR(rawMixCalc.hppPerKg)} / kg
                    </span>
                  </div>
                </div>

                <div className="space-y-2 text-xs border border-[#E2E8F0] rounded-xl p-4">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Standard / Sim Selling Price</span>
                    <span className="font-bold">{formatIDR(rawMixCalc.sellingPrice)} / kg</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Gross Profit / kg</span>
                    <span
                      className={`font-bold ${
                        rawMixCalc.grossProfitPerKg >= 0 ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {formatIDR(rawMixCalc.grossProfitPerKg)} / kg
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Gross Profit Margin</span>
                    <span className="font-bold text-[#111827]">
                      {rawMixCalc.grossMarginPct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Packaging Cost</span>
                    <span className="font-medium">{formatIDR(rawMixCalc.packagingCost)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  onClick={() =>
                    setTraceabilityData({
                      skuName: rawMixCalc.targetSku?.name || "Raw Mix",
                      skuCode: hppSkuCode,
                      hppPerKg: rawMixCalc.hppPerKg,
                      totalHpp: rawMixCalc.totalHpp,
                      qtyKg: rawMixCalc.total,
                      items: [
                        {
                          title: `Meat (${meatPct}% — ${formatQty(rawMixCalc.meatKg)})`,
                          batch: `${rawMixCalc.meatBatch?.batchCode} · ${rawMixCalc.meatBatch?.origin}`,
                          cost: rawMixCalc.meatCost,
                          detail: `${formatQty(rawMixCalc.meatKg)} × ${formatIDR(rawMixCalc.meatBatch?.unitCost)}/kg`,
                        },
                        {
                          title: `Liver/Kidney (${organPct}% — ${formatQty(rawMixCalc.organKg)})`,
                          batch: `${rawMixCalc.organBatch?.batchCode} · ${rawMixCalc.organBatch?.origin}`,
                          cost: rawMixCalc.organCost,
                          detail: `${formatQty(rawMixCalc.organKg)} × ${formatIDR(rawMixCalc.organBatch?.unitCost)}/kg`,
                        },
                        {
                          title: `Fat (${fatPct}% — ${formatQty(rawMixCalc.fatKg)})`,
                          batch: `${rawMixCalc.fatBatch?.batchCode} · ${rawMixCalc.fatBatch?.origin}`,
                          cost: rawMixCalc.fatCost,
                          detail: `${formatQty(rawMixCalc.fatKg)} × ${formatIDR(rawMixCalc.fatBatch?.unitCost)}/kg`,
                        },
                        {
                          title: `Packaging (${formatQty(rawMixCalc.total)})`,
                          batch: "PKG-STD",
                          cost: rawMixCalc.packagingCost,
                          detail: `${formatQty(rawMixCalc.total)} × ${formatIDR(rawMixCalc.pkgRate)}/kg`,
                        },
                      ],
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-slate-800"
                >
                  <Eye className="w-4 h-4" /> Inspect Cost Traceability
                </button>

                <button
                onClick={handleSaveSnapshot}
                disabled={busy || !canWrite}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EA580C] text-white text-xs font-semibold hover:bg-[#C2410C] disabled:opacity-50"
              >
                  <BookmarkCheck className="w-4 h-4" /> Save HPP Snapshot
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            7. SALES & PROFITABILITY
           ===================================================================== */}
        {activeNav === "sales-profit" && (
          <div className="space-y-6">
            {/* Sales KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-[#E2E8F0]">
                <span className="text-xs text-[#64748B]">Recorded Revenue</span>
                <div className="text-xl font-bold text-[#111827] mt-1">
                  {formatIDR(salesSummary.revenue)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-[#E2E8F0]">
                <span className="text-xs text-[#64748B]">Recorded COGS</span>
                <div className="text-xl font-bold text-[#334155] mt-1">
                  {formatIDR(salesSummary.cogs)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-[#E2E8F0]">
                <span className="text-xs text-[#64748B]">Gross Profit</span>
                <div className="text-xl font-bold text-emerald-700 mt-1">
                  {formatIDR(salesSummary.grossProfit)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-[#E2E8F0]">
                <span className="text-xs text-[#64748B]">Gross Profit Margin</span>
                <div className="text-xl font-bold text-[#EA580C] mt-1">
                  {salesSummary.grossMarginPct.toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#475569]">
              <strong>Accounting Separation:</strong> Gross Profit di atas belum mengurangi{" "}
              <em>Monthly Fixed Overhead</em> ({formatIDR(totalFixedOverhead)}/bulan). Persediaan yang belum terjual tetap tercatat sebagai aset inventori, bukan COGS.
            </div>

            {/* Record Sale Form */}
            <form
              onSubmit={handleRecordSale}
              className="bg-white p-5 rounded-2xl border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
            >
              <input
                type="text"
                placeholder="Customer"
                value={saleCustomer}
                onChange={(e) => setSaleCustomer(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#CBD5E1]"
              />
              <select
                value={saleSkuCode}
                onChange={(e) => {
                  setSaleSkuCode(e.target.value);
                  setSaleBatchId("");
                  const p = products.find((x) => x.sku === e.target.value);
                  setSalePricePerKg(p && p.sellingPrice ? String(p.sellingPrice) : "");
                }}
                className="px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white"
              >
                <option value="">Pilih SKU…</option>
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.sku}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
              <select
                value={saleBatchId}
                onChange={(e) => setSaleBatchId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white lg:col-span-2"
              >
                <option value="">Batch: otomatis FIFO ({saleBatches.length} batch tersedia)</option>
                {saleBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchCode} · {b.origin} · {formatIDR(b.unitCost)}/kg (Avl: {formatQty(b.qtyKg)})
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.5"
                placeholder="Qty (kg)"
                value={saleQtyKg}
                onChange={(e) => setSaleQtyKg(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#CBD5E1]"
              />
              <input
                type="number"
                placeholder="Selling Price/kg"
                value={salePricePerKg}
                onChange={(e) => setSalePricePerKg(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#CBD5E1]"
              />
              <input
                type="number"
                placeholder="Diskon (IDR)"
                value={saleDiscount}
                onChange={(e) => setSaleDiscount(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#CBD5E1]"
              />
              <button
                type="submit"
                disabled={busy || !canWrite}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#C2410C] disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> Catat Penjualan
              </button>
            </form>

            {/* Sales Table */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] uppercase text-[#475569]">
                  <tr>
                    <th className="py-3 px-3.5">Invoice</th>
                    <th className="py-3 px-3.5">Customer</th>
                    <th className="py-3 px-3.5">SKU</th>
                    <th className="py-3 px-3.5 text-right">Qty</th>
                    <th className="py-3 px-3.5 text-right">Revenue</th>
                    <th className="py-3 px-3.5 text-right">COGS</th>
                    <th className="py-3 px-3.5 text-right">Gross Profit</th>
                    <th className="py-3 px-3.5 text-right">Margin</th>
                    {isAdmin && <th className="py-3 px-2"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {sales.length === 0 && <EmptyRow cols={isAdmin ? 9 : 8} text="Belum ada penjualan." />}
                  {sales.map((s) => {
                    const rev = s.qtyKg * s.pricePerKg - (s.discount || 0);
                    const cogs = s.qtyKg * s.unitCogs;
                    const gp = rev - cogs;
                    const gm = rev > 0 ? (gp / rev) * 100 : 0;
                    return (
                      <tr key={s.id}>
                        <td className="py-2.5 px-3.5 font-mono font-semibold">{s.invoice}</td>
                        <td className="py-2.5 px-3.5">{s.customer}</td>
                        <td className="py-2.5 px-3.5 font-medium">{s.skuCode}</td>
                        <td className="py-2.5 px-3.5 text-right">{formatQty(s.qtyKg)}</td>
                        <td className="py-2.5 px-3.5 text-right font-semibold">{formatIDR(rev)}</td>
                        <td className="py-2.5 px-3.5 text-right text-[#475569]">{formatIDR(cogs)}</td>
                        <td className={`py-2.5 px-3.5 text-right font-bold ${gp < 0 ? "text-red-700" : "text-emerald-700"}`}>
                          {formatIDR(gp)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold">{gm.toFixed(1)}%</td>
                        {isAdmin && <td className="py-2.5 px-2 text-right"><DelBtn onClick={() => handleDeleteSale(s)} /></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =====================================================================
            8. REPORTS & HISTORICAL HPP SNAPSHOTS
           ===================================================================== */}
        {activeNav === "reports" && (
          <div className="space-y-6">
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#111827]">
                  Historical HPP Snapshots & Costing Reports
                </h3>
                <p className="text-xs text-[#64748B]">
                  Snapshot historis tetap terjaga meskipun harga master atau parameter yield diperbarui hari ini
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
                <button
                  onClick={handleExportSalesCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> Export Sales CSV
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold hover:bg-[#C2410C]"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / PDF View
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {snapshots.length === 0 && (
                <EmptyBox text="Belum ada snapshot. Simpan dari Universal HPP & What-If." />
              )}
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="bg-white p-5 rounded-2xl border border-[#E2E8F0] flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold text-[#EA580C]">
                        {snap.skuCode}
                      </span>
                      <span className="text-sm font-bold text-[#111827]">{snap.skuName}</span>
                      <StatusBadge type="actual">Snapshot · {snap.timestamp}</StatusBadge>
                    </div>
                    <p className="text-xs text-[#64748B]">
                      Scenario: {snap.scenario} · Qty: {formatQty(snap.qtyKg)} · Total HPP:{" "}
                      <strong>{formatIDR(snap.totalHpp)}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-[11px] text-[#64748B]">HPP / kg</div>
                      <div className="text-base font-bold text-[#111827]">
                        {formatIDR(snap.hppPerKg)}/kg
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        setTraceabilityData({
                          skuName: snap.skuName,
                          skuCode: snap.skuCode,
                          hppPerKg: snap.hppPerKg,
                          totalHpp: snap.totalHpp,
                          qtyKg: snap.qtyKg,
                          items: snap.breakdown.map((b) => ({
                            title: b.label,
                            batch: b.batch,
                            cost: b.cost,
                            detail: b.note,
                          })),
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold hover:bg-slate-50"
                    >
                      Trace
                    </button>
                    {isAdmin && (
                      <DelBtn
                        onClick={() =>
                          deleteRow("hpp_snapshots", snap.id, "snapshots", `snapshot ${snap.skuCode} (${snap.timestamp})`, {
                            title: "Hapus snapshot HPP ini?",
                            effects: ["Hanya catatan snapshot yang dihapus; stok dan transaksi tidak berubah"],
                          })
                        }
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {activeNav === "users" && isAdmin && <Pengguna />}
        {activeNav.startsWith("app-") && <EcoPage id={activeNav} />}
        {confirmBox && <ConfirmDialog box={confirmBox} onClose={closeConfirm} />}
      </main>

      {/* =====================================================================
          SLIDE-OVER COST TRACEABILITY DRAWER
         ===================================================================== */}
      {traceabilityData && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-[#E2E8F0] p-6 overflow-y-auto flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-4">
                <div>
                  <StatusBadge type="orange">Cost Traceability Breakdown</StatusBadge>
                  <h3 className="text-lg font-bold text-[#111827] mt-1.5">
                    {traceabilityData.skuName}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    SKU: <span className="font-mono">{traceabilityData.skuCode}</span> · Qty:{" "}
                    {formatQty(traceabilityData.qtyKg)}
                  </p>
                </div>
                <button
                  onClick={() => setTraceabilityData(null)}
                  className="p-2 rounded-lg border border-[#E2E8F0] hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between">
                <div>
                  <div className="text-xs text-[#64748B]">Total HPP</div>
                  <div className="text-lg font-bold text-[#111827]">
                    {formatIDR(traceabilityData.totalHpp)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-[#64748B]">HPP per kg</div>
                  <div className="text-lg font-bold text-[#EA580C]">
                    {formatIDR(traceabilityData.hppPerKg)}/kg
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                  Material, Batch & Process Layers
                </div>
                {traceabilityData.items.map((it, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-xl border border-[#E2E8F0] bg-white space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-[#111827]">
                      <span>{it.title}</span>
                      <span className="text-[#EA580C]">{formatIDR(it.cost)}</span>
                    </div>
                    <div className="text-[11px] font-mono text-[#475569]">{it.batch}</div>
                    <div className="text-[11px] text-[#64748B]">{it.detail}</div>
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={() => setTraceabilityData(null)}
              className="mt-6 w-full py-2.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-slate-800"
            >
              Tutup Rincian Traceability
            </button>
          </div>
        </div>
      )}
    </div>
  );
}