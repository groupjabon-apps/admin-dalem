import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Hanya publishable key yang boleh ada di frontend. Tolak bila ada yang keliru memasukkan secret key.
if (key && /^(sb_secret_|eyJ[^.]+\.eyJ[^.]*cm9sZSI6InNlcnZpY2Vfcm9sZS)/.test(key)) {
  throw new Error('Konfigurasi berbahaya: secret/service_role key tidak boleh dipakai di frontend.');
}

export const configured = Boolean(url && key);
export const supabase = configured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
  : null;

export function errMsg(e) {
  const m = e?.message || String(e || 'Terjadi kesalahan');
  if (/schema cache|Could not find the (table|function)|relation .* does not exist/i.test(m))
    return 'Database belum disiapkan. Admin perlu menjalankan file supabase/01_schema_lengkap.sql di Supabase SQL Editor.';
  if (/row-level security|permission denied|42501/i.test(m)) return 'Akses ditolak untuk peran Anda.';
  if (/duplicate key/i.test(m)) return 'Data dengan kode/nama yang sama sudah ada.';
  if (/rabbit_tiers_no_overlap|conflicting key/i.test(m)) return 'Rentang bobot tumpang tindih dengan tier lain di kategori yang sama.';
  if (/violates check constraint/i.test(m)) return 'Isian tidak valid (cek format kode, angka negatif, atau batas nilai).';
  if (/violates foreign key/i.test(m)) return 'Data masih dipakai di catatan lain sehingga tidak bisa dihapus.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Tidak dapat terhubung ke server. Periksa internet Anda.';
  if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah.';
  return m;
}
