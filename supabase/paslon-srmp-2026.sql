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
  $t$Mewujudkan OSIS yang aktif, kreatif dan peduli lingkungan demi terwujudnya siswa yang berprestasi, berkarakter, berakhlak mulia serta mendukung seluruh bentuk potensi siswa$t$,
  $t$1. Menanamkan etika, sopan santun serta adab yang baik dalam keseharian siswa
Contoh menerapkan 3S:
- Senyum
- Salam
- Sapa
2. Menumbuhkan rasa solidaritas, kebersamaan. Serta mencegah segala bentuk bullying atau kekerasan di sekolah
3. Mewadahi dan mengoptimalkan bakat, minat, serta prestasi siswa melalui ekstrakurikuler yang aktif
4. Menjadi jembatan yang terbuka dan adil antara siswa dan pihak sekolah dalam menampung aspirasi$t$,
  $t$1. Dinding karya seni rupa
Jadi para siswa bisa memasang karya mereka sendiri untuk dipajang di depan umum
2. Melaksanakan drama atau teater cerita rakyat di beberapa acara$t$,
  'coral', 1
),
(
  '02',
  'Khayla Putri Rahayu', '8A',
  'Rizki Azka Permana', '7A',
  'KP',
  $t$Bersama, berkarya, berprestasi.$t$,
  '',
  $t$Ingin mewujudkan sekolah yang tinggi dengan kreativitas siswa dan siswi yang mempunyai karakter yang disiplin, bertanggung jawab, saling menghargai, yang bisa mengembangkan bakat dalam dirinya dan berakhlak mulya$t$,
  $t$1. Meningkatkan kedisiplinan dan tanggung jawab dengan mengajak seluruh siswa untuk menaati peraturan sekolah
2. Mengembangkan potensi bakat dan kreativitas siswa melalui ekstrakurikuler
3. Meningkatkan kesadaran akan kebersihan dan kenyamanan sekolah
4. Menjadikan OSIS sebagai organisasi yang aktif dan bertanggung jawab
5. Mempererat rasa kekeluargaan dengan cara hidup dengan rukun silih asuh silih asah dan tidak membuat kelompok dalam pertemanan$t$,
  $t$1. One day one good habit
Membiasakan 1 perilaku setiap hari
2. Art exhibition
Melakukan pameran antar kelas dengan menampilkan sebuah karya di depan kelas
3. Pelatihan membaca
Melakukan latihan membaca untuk para siswa yang belum terlalu lancar membaca$t$,
  'sage', 2
),
(
  '03',
  'Mohammad Nafis Arrahman', '7D',
  'Siti Habibah', '7A',
  'MN',
  $t$Bergerak bersama, berkarya nyata, berdampak luar biasa.$t$,
  '',
  $t$Menjadikan OSIS sebagai wadah yang aktif, kolaboratif, dan inovatif untuk melahirkan siswa berkarakter, berprestasi, serta peduli lingkungan$t$,
  $t$1. Membuka kanal aspirasi transparan mudah diakses seluruh siswa.
2. Memperkuat sinergi antara OSIS, ekstrakurikuler, dan guru
3. Menumbuhkan budaya disiplin dan saling menghargai$t$,
  $t$1. Bazar
2. Seni gambar
3. Cerdas cermat
4. Seni karawitan$t$,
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
