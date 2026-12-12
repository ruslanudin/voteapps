-- =====================================================================
-- SuaraKita — Data pasangan calon OSIS SRMP Soreang 2026
-- Jalankan di Supabase: Dashboard → SQL Editor → New query.
-- (Idempotent: aman dijalankan berulang kali.)
--
-- - Menambah kolom kelas, slogan, dan misi pada tabel candidates.
-- - Mengisi data paslon 01, 02, 03 (nama, kelas, slogan, visi, misi,
--   program kerja). Profil contoh lama dikosongkan.
-- - TIDAK mengubah foto, warna, urutan, nomor paslon, maupun suara.
-- =====================================================================

begin;

alter table public.candidates
  add column if not exists president_class text not null default '',
  add column if not exists vice_class text not null default '',
  add column if not exists slogan text not null default '',
  add column if not exists mission text not null default '';

insert into public.candidates
  (number, president, president_class, vice, vice_class, initials, slogan, profile, vision, mission, program, color, position)
values
(
  '01',
  'Alif Basysyar Burhannaudin', '7E',
  'Muhammad Riansyah', '7F',
  'AB',
  $t$Bersama 01, sekolah rakyat selalu maju, generasi cerdas, masa depan emas.$t$,
  '',
  $t$Mewujudkan OSIS yang aktif, kreatif, dan peduli lingkungan demi terwujudnya siswa yang berprestasi, berkarakter, dan berakhlak mulia, serta mendukung seluruh potensi siswa.$t$,
  $t$1. Menanamkan etika, sopan santun, dan adab yang baik dalam keseharian siswa, misalnya dengan membiasakan 3S: senyum, salam, sapa.
2. Menumbuhkan rasa solidaritas dan kebersamaan, serta mencegah segala bentuk perundungan (bullying) dan kekerasan di sekolah.
3. Mewadahi dan mengoptimalkan bakat, minat, serta prestasi siswa melalui ekstrakurikuler yang aktif.
4. Menjadi jembatan yang terbuka dan adil antara siswa dan pihak sekolah dalam menampung aspirasi.$t$,
  $t$1. Dinding Karya Seni Rupa
Tempat siswa memajang karya seni rupa mereka sendiri di depan umum.
2. Drama atau Teater Cerita Rakyat
Pementasan drama atau teater cerita rakyat di beberapa acara.$t$,
  'coral', 1
),
(
  '02',
  'Khayla Putri Rahayu', '8A',
  'Rizki Azka Permana', '7A',
  'KP',
  $t$Bersama, berkarya, berprestasi.$t$,
  '',
  $t$Mewujudkan sekolah yang siswa-siswinya memiliki kreativitas tinggi, berkarakter disiplin, bertanggung jawab, dan saling menghargai, mampu mengembangkan bakat dalam dirinya, serta berakhlak mulia.$t$,
  $t$1. Meningkatkan kedisiplinan dan tanggung jawab dengan mengajak seluruh siswa menaati peraturan sekolah.
2. Mengembangkan potensi, bakat, dan kreativitas siswa melalui ekstrakurikuler.
3. Meningkatkan kesadaran akan kebersihan dan kenyamanan sekolah.
4. Menjadikan OSIS organisasi yang aktif dan bertanggung jawab.
5. Mempererat rasa kekeluargaan dengan hidup rukun, silih asuh silih asah, dan tidak membentuk kelompok-kelompok dalam pertemanan.$t$,
  $t$1. One Day One Good Habit
Membiasakan satu perilaku baik setiap hari.
2. Art Exhibition
Pameran karya antarkelas yang ditampilkan di depan kelas.
3. Pelatihan Membaca
Latihan membaca bagi siswa yang belum terlalu lancar membaca.$t$,
  'sage', 2
),
(
  '03',
  'Mohammad Nafis Arrahman', '7D',
  'Siti Habibah', '7A',
  'MN',
  $t$Bergerak bersama, berkarya nyata, berdampak luar biasa.$t$,
  '',
  $t$Menjadikan OSIS sebagai wadah yang aktif, kolaboratif, dan inovatif untuk melahirkan siswa yang berkarakter, berprestasi, serta peduli lingkungan.$t$,
  $t$1. Membuka kanal aspirasi yang transparan dan mudah diakses oleh seluruh siswa.
2. Memperkuat sinergi antara OSIS, ekstrakurikuler, dan guru.
3. Menumbuhkan budaya disiplin dan saling menghargai.$t$,
  $t$1. Bazar
2. Seni Gambar
3. Cerdas Cermat
4. Seni Karawitan$t$,
  'blue', 3
)
on conflict (number) do update set
  president = excluded.president,
  president_class = excluded.president_class,
  vice = excluded.vice,
  vice_class = excluded.vice_class,
  initials = excluded.initials,
  slogan = excluded.slogan,
  profile = excluded.profile,
  vision = excluded.vision,
  mission = excluded.mission,
  program = excluded.program;

commit;

-- Minta API Supabase membaca ulang kolom baru.
notify pgrst, 'reload schema';
