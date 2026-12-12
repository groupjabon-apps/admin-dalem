# Admin Dalem · Rabbit Fresh

Sistem internal **costing & profitabilitas** Rabbit Fresh (PT Jabon Group Nusantara):
master data, pembelian, stok per batch, produksi (joint cost potong/deboning & reproses raw mix),
kalkulator HPP + what-if, penjualan & laba per SKU, laporan, pengguna & audit log.

- Frontend: React + Vite (static, di-host di GitHub Pages)
- Backend: Supabase (Postgres + Auth + Row Level Security)
- Alamat: https://groupjabon-apps.github.io/admin-dalem/

## Keamanan (wajib dibaca)

| Hal | Penjelasan |
|---|---|
| **Secret key / service_role** | TIDAK pernah dipakai di aplikasi ini dan tidak boleh di-commit. Aplikasi menolak jalan bila secret key dimasukkan. |
| **Publishable key** | Memang dirancang publik dan pasti terlihat di file JS yang di-deploy. Ia **tidak** membuka data apa pun. |
| **Perlindungan data** | Semua tabel memakai RLS: hanya akun login yang terdaftar sebagai staf aktif yang bisa membaca. Orang luar / akun tak terdaftar melihat 0 data. |
| **Peran** | `admin` (semua, termasuk master data & pengguna), `operator` (catat transaksi), `viewer` (hanya lihat). |
| **Transaksi stok** | Hanya lewat fungsi server (RPC) yang memvalidasi stok & menghitung HPP secara atomik. Tabel stok/penjualan tidak bisa diubah langsung dari browser. |
| **Audit** | Setiap perubahan dicatat (siapa, kapan, sebelum/sesudah) di `audit_log`, hanya bisa dibaca admin. |
| **Sesi** | Logout otomatis setelah 30 menit tidak aktif. |

## Setup Supabase (sekali saja)

1. **SQL Editor → New query** → tempel isi `supabase/01_schema_lengkap.sql` → **Run**.
2. **Authentication → Sign In / Providers → Email**: matikan **Allow new users to sign up**
   (akun hanya dibuat oleh admin).
3. **Authentication → Users → Add user → Create new user**: email + kata sandi kuat, centang **Auto Confirm User**.
4. Buka `supabase/02_jadikan_admin_pertama.sql`, ganti `EMAIL_ADMIN@DOMAIN.COM` dengan email tadi → **Run**.
5. **Authentication → URL Configuration → Site URL**: `https://groupjabon-apps.github.io/admin-dalem/`
6. Staf berikutnya: buat akun di langkah 3, lalu daftarkan perannya dari menu **Pengguna & Audit** di aplikasi.

> Paket Free: project di-pause bila 7 hari tanpa aktivitas, dan tidak ada backup otomatis.
> Ekspor CSV rutin dari menu Laporan/Stok, atau upgrade ke Pro saat sudah dipakai harian.

## Pengembangan lokal

```bash
npm install
cp .env.example .env.local   # isi URL & PUBLISHABLE key (bukan secret!)
npm run dev
```

Uji skema database (Postgres lokal, tanpa menyentuh server):

```bash
node supabase/test/uji_skema.mjs
```

## Deploy ke GitHub Pages

```bash
npm run deploy    # build lalu push folder dist ke branch gh-pages
```

Di GitHub: **Settings → Pages → Source: Deploy from a branch → `gh-pages` / root**.

## Alur pakai singkat

1. **Master Data**: isi SKU & harga jual, harga beli trading, tier kelinci hidup, biaya proses, overhead, yield.
2. **Pembelian**: setiap pembelian membuat batch (`BCH-TRD-…` / `BCH-LVR-…`) dengan HPP/kg.
3. **Produksi**: potong kelinci hidup / deboning karkas → joint cost dialokasikan (NRV atau berat) ke batch output;
   reproses/raw mix → gabungan beberapa batch menjadi batch baru (`BCH-MIX-…`).
4. **Penjualan**: pilih batch → faktur otomatis (`INV-YYYYMM-0001`), HPP diambil dari batch tersebut.
5. **Laporan**: laba rugi ringkas per periode, rincian per SKU, snapshot HPP, ekspor CSV / cetak PDF.
