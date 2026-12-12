-- =====================================================================
-- SuaraKita — Merapikan teks visi, misi, dan program kerja paslon
-- OSIS SRMP Soreang 2026.
-- Jalankan di Supabase: Dashboard → SQL Editor → New query.
-- (Idempotent: aman dijalankan berulang kali.)
--
-- - Hanya mengubah kolom vision, mission, dan program untuk paslon 01-03.
-- - TIDAK mengubah nama, kelas, slogan, foto, warna, urutan, nomor paslon,
--   maupun suara.
-- - Program kerja: baris bernomor = nama program, baris di bawahnya
--   (tanpa nomor) = penjelasannya.
-- - Jalankan setelah paslon-srmp-2026.sql (kolom misi harus sudah ada).
-- =====================================================================

begin;

update public.candidates set
  vision = $t$Mewujudkan OSIS yang aktif, kreatif, dan peduli lingkungan demi terwujudnya siswa yang berprestasi, berkarakter, dan berakhlak mulia, serta mendukung seluruh potensi siswa.$t$,
  mission = $t$1. Menanamkan etika, sopan santun, dan adab yang baik dalam keseharian siswa, misalnya dengan membiasakan 3S: senyum, salam, sapa.
2. Menumbuhkan rasa solidaritas dan kebersamaan, serta mencegah segala bentuk perundungan (bullying) dan kekerasan di sekolah.
3. Mewadahi dan mengoptimalkan bakat, minat, serta prestasi siswa melalui ekstrakurikuler yang aktif.
4. Menjadi jembatan yang terbuka dan adil antara siswa dan pihak sekolah dalam menampung aspirasi.$t$,
  program = $t$1. Dinding Karya Seni Rupa
Tempat siswa memajang karya seni rupa mereka sendiri di depan umum.
2. Drama atau Teater Cerita Rakyat
Pementasan drama atau teater cerita rakyat di beberapa acara.$t$
where number = '01';

update public.candidates set
  vision = $t$Mewujudkan sekolah yang siswa-siswinya memiliki kreativitas tinggi, berkarakter disiplin, bertanggung jawab, dan saling menghargai, mampu mengembangkan bakat dalam dirinya, serta berakhlak mulia.$t$,
  mission = $t$1. Meningkatkan kedisiplinan dan tanggung jawab dengan mengajak seluruh siswa menaati peraturan sekolah.
2. Mengembangkan potensi, bakat, dan kreativitas siswa melalui ekstrakurikuler.
3. Meningkatkan kesadaran akan kebersihan dan kenyamanan sekolah.
4. Menjadikan OSIS organisasi yang aktif dan bertanggung jawab.
5. Mempererat rasa kekeluargaan dengan hidup rukun, silih asuh silih asah, dan tidak membentuk kelompok-kelompok dalam pertemanan.$t$,
  program = $t$1. One Day One Good Habit
Membiasakan satu perilaku baik setiap hari.
2. Art Exhibition
Pameran karya antarkelas yang ditampilkan di depan kelas.
3. Pelatihan Membaca
Latihan membaca bagi siswa yang belum terlalu lancar membaca.$t$
where number = '02';

update public.candidates set
  vision = $t$Menjadikan OSIS sebagai wadah yang aktif, kolaboratif, dan inovatif untuk melahirkan siswa yang berkarakter, berprestasi, serta peduli lingkungan.$t$,
  mission = $t$1. Membuka kanal aspirasi yang transparan dan mudah diakses oleh seluruh siswa.
2. Memperkuat sinergi antara OSIS, ekstrakurikuler, dan guru.
3. Menumbuhkan budaya disiplin dan saling menghargai.$t$,
  program = $t$1. Bazar
2. Seni Gambar
3. Cerdas Cermat
4. Seni Karawitan$t$
where number = '03';

commit;
