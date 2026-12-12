-- Foto header event dan foto gabungan paslon.
-- Aman dijalankan berulang kali dan aman saat pemilihan berlangsung:
-- hanya menambah dua kolom kosong, tidak mengubah suara, pemilih, atau data lain.
alter table public.settings add column if not exists header_photo text;
alter table public.candidates add column if not exists pair_photo text;
