import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, errMsg } from './supabase';
import { n } from './format';

const SOURCES = {
  categories: (q) => q.from('categories').select('*').order('sort').order('name'),
  products: (q) => q.from('products').select('*').order('sku'),
  tradingPrices: (q) => q.from('trading_prices').select('*').order('code'),
  rabbitTiers: (q) => q.from('rabbit_tiers').select('*').order('category').order('min_kg'),
  directCosts: (q) => q.from('direct_costs').select('*').order('name'),
  overheads: (q) => q.from('overhead_costs').select('*').order('name'),
  yields: (q) => q.from('yield_params').select('*').order('stage').order('sort').order('name'),
  batches: (q) => q.from('batches').select('*').order('batch_date', { ascending: false }).order('created_at', { ascending: false }).limit(5000),
  movements: (q) => q.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(3000),
  runs: (q) => q.from('production_runs').select('*').order('created_at', { ascending: false }).limit(500),
  sales: (q) => q.from('sales').select('*').order('sale_date', { ascending: false }).order('created_at', { ascending: false }).limit(5000),
  snapshots: (q) => q.from('hpp_snapshots').select('*').order('created_at', { ascending: false }).limit(500),
};
const EMPTY = Object.fromEntries(Object.keys(SOURCES).map((k) => [k, []]));

const Ctx = createContext(null);

export function DataProvider({ staff, children }) {
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async (keys) => {
    const list = keys?.length ? keys : Object.keys(SOURCES);
    const res = await Promise.all(list.map((k) => SOURCES[k](supabase)));
    const patch = {}; let firstErr = '';
    res.forEach((r, i) => { if (r.error) firstErr ||= errMsg(r.error); else patch[list[i]] = r.data || []; });
    setData((d) => ({ ...d, ...patch }));
    setError(firstErr);
    setLoading(false);
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const derived = useMemo(() => {
    const productById = Object.fromEntries(data.products.map((p) => [p.id, p]));
    const catById = Object.fromEntries(data.categories.map((c) => [c.id, c]));
    const stockBatches = data.batches.filter((b) => n(b.qty_kg) > 0.0005);
    const totalOverhead = data.overheads.filter((o) => o.is_active).reduce((s, o) => s + n(o.amount), 0);
    return { productById, catById, stockBatches, totalOverhead };
  }, [data]);

  const role = staff?.role;
  const value = useMemo(() => ({
    ...data, ...derived, loading, error, reload, staff, role,
    isAdmin: role === 'admin', canWrite: role === 'admin' || role === 'operator',
  }), [data, derived, loading, error, reload, staff, role]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useData = () => useContext(Ctx);

// Panggil RPC; supabase-js memakai `select * from fn(...)` sehingga fungsi hanya dieksekusi sekali.
export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(errMsg(error));
  return data;
}
