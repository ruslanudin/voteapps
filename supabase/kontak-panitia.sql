-- Kontak panitia untuk halaman Tentang (/tentang).
-- Aman dijalankan berulang kali dan aman saat pemilihan berlangsung:
-- hanya menambah dua kolom kosong di tabel settings, tidak mengubah suara,
-- pemilih, paslon, atau pengaturan lain.
alter table public.settings add column if not exists contact_name text;
alter table public.settings add column if not exists contact_whatsapp text;
