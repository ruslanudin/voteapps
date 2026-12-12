-- Tempat penyimpanan foto (header acara dan foto paslon) sebagai berkas.
-- Database hanya menyimpan alamat fotonya, sehingga halaman pemilih ringan.
-- Bucket "foto" bersifat publik untuk dibaca; unggahan hanya lewat server
-- (service role), jadi tidak perlu policy tambahan.
-- Aman dijalankan berulang kali dan aman saat pemilihan berlangsung:
-- tidak mengubah tabel suara, pemilih, maupun paslon.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foto', 'foto', true, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
