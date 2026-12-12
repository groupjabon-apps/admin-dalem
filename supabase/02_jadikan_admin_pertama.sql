-- =============================================================================
--  JADIKAN ADMIN PERTAMA (jalankan SEKALI setelah 01_schema_lengkap.sql)
--
--  1. Supabase Dashboard > Authentication > Users > Add user > Create new user
--     isi email + kata sandi kuat, centang "Auto Confirm User".
--  2. Ganti EMAIL_ADMIN@DOMAIN.COM di bawah dengan email tersebut, lalu Run.
--  Staf berikutnya cukup ditambahkan dari menu "Pengguna" di aplikasi admin.
-- =============================================================================
insert into public.staff (user_id, full_name, email, role, is_active)
select id, 'Admin Utama', lower(email), 'admin', true
from auth.users
where lower(email) = lower('EMAIL_ADMIN@DOMAIN.COM')
on conflict (user_id) do update set role = 'admin', is_active = true;

-- Cek hasil (harus muncul 1 baris dengan role = admin):
select user_id, email, role, is_active from public.staff;
