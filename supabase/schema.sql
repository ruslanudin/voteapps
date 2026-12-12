-- =====================================================================
-- SuaraKita — Schema Supabase (PostgreSQL)
-- Jalankan file ini di Supabase: Dashboard → SQL Editor → New query.
-- (Idempotent: aman dijalankan ulang.)
-- =====================================================================

-- 1) Pengaturan pemilihan (single row)
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  school_name text not null default 'SMA Nusantara',
  event_title text not null default 'PEMILIHAN KETUA & WAKIL KETUA OSIS 2026',
  start_date text not null default '2026-12-14T07:00',
  end_date text not null default '2026-12-14T21:00',
  status text not null default 'active' check (status in ('draft', 'scheduled', 'active', 'closed')),
  theme text not null default 'violet' check (theme in ('violet', 'emerald', 'sunset', 'ocean', 'midnight')),
  updated_at timestamptz not null default now()
);

-- 2) Pasangan calon
create table if not exists public.candidates (
  id bigint generated always as identity primary key,
  number text not null unique,
  president text not null default '',
  vice text not null default '',
  color text not null default 'sage' check (color in ('coral', 'sage', 'blue')),
  initials text not null default '',
  photo text,
  vice_photo text,
  profile text not null default '',
  vision text not null default '',
  program text not null default '',
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- Kelas, slogan, dan misi paslon (ditambahkan kemudian; lihat
-- supabase/paslon-srmp-2026.sql untuk data SRMP Soreang 2026).
alter table public.candidates
  add column if not exists president_class text not null default '',
  add column if not exists vice_class text not null default '',
  add column if not exists slogan text not null default '',
  add column if not exists mission text not null default '';

-- 3) Daftar pemilih & status suara
create table if not exists public.voters (
  id text primary key,
  name text not null default '',
  class_name text not null default '',
  has_voted boolean not null default false,
  -- Token undangan 6 karakter yang dicetak pada surat undangan pemilihan.
  token text not null default '',
  updated_at timestamptz not null default now()
);

-- Surat suara anonim (tidak ada voter_id agar pilihan tidak bisa
-- dilacak kembali ke identitas pemilih). created_at hanya menyimpan tanggal
-- (tanpa jam) agar tidak bisa dicocokkan dengan voters.updated_at.
-- Database lama: jalankan supabase/vote-anonymity.sql.
create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  candidate_number text not null,
  created_at timestamptz not null default date_trunc('day', now())
);

alter table public.votes
  alter column created_at set default date_trunc('day', now());

-- Penghitung suara per paslon. Sejak supabase/security-update.sql, suara hanya
-- disimpan sebagai jumlah, sehingga urutan memilih tidak tersimpan di mana pun.
-- Tabel votes tetap ada untuk kompatibilitas dengan database lama.
create table if not exists public.vote_counts (
  candidate_number text primary key,
  votes bigint not null default 0 check (votes >= 0)
);

-- Keamanan: semua akses dilakukan dari server (service role), jadi
-- anon key tidak boleh membaca/menulis langsung. RLS dikunci penuh.
alter table public.settings enable row level security;
alter table public.candidates enable row level security;
alter table public.voters enable row level security;
alter table public.votes enable row level security;
alter table public.vote_counts enable row level security;

-- 4) Identitas berita acara (logo sekolah, nomor, penanda tangan & NIP)
--    Ditambahkan setelah tabel awal dibuat agar aman dijalankan ulang.
alter table public.settings
  add column if not exists logo text,
  add column if not exists report_number text not null default '',
  add column if not exists report_place text not null default '',
  add column if not exists report_date text not null default '',
  add column if not exists report_chair text not null default '',
  add column if not exists report_chair_nip text not null default '',
  add column if not exists report_secretary text not null default '',
  add column if not exists report_secretary_nip text not null default '',
  add column if not exists report_principal text not null default '',
  add column if not exists report_principal_nip text not null default '',
  add column if not exists report_include_classes boolean not null default false,
  -- Kontak panitia di halaman Tentang (lihat supabase/kontak-panitia.sql).
  add column if not exists contact_name text,
  add column if not exists contact_whatsapp text;

-- 5) Token undangan pemilihan (6 karakter). Ditambahkan terpisah agar aman
--    dijalankan pada database yang sudah ada. Detail backfill token lama ada
--    di supabase/voter-tokens.sql.
alter table public.voters
  add column if not exists token text not null default '';

create unique index if not exists voters_token_unique
  on public.voters (token)
  where token <> '';

-- =====================================================================
-- Seed data awal
-- =====================================================================
insert into public.settings (id, school_name, event_title, start_date, end_date, status, theme)
values (1, 'SMA Nusantara', 'PEMILIHAN KETUA & WAKIL KETUA OSIS 2026', '2026-12-14T07:00', '2026-12-14T21:00', 'active', 'violet')
on conflict (id) do nothing;

insert into public.candidates (number, president, vice, color, initials, profile, vision, program, position)
values
  ('01', 'Nadia Putri Ramadhani', 'Raka Aditya Pratama', 'coral', 'NP', 'Ketua kelas XI IPA 1 yang aktif di ekstrakurikuler debat dan pernah memimpin kegiatan sosial sekolah.', 'Mewujudkan sekolah yang aktif, inklusif, dan menjadi ruang bertumbuh bagi semua.', 'Ruang aspirasi siswa · Jumat berkarya · Pekan olahraga bersama', 1),
  ('02', 'Farhan Maulana', 'Alya Safitri N.', 'sage', 'FM', 'Pengurus OSIS bidang lingkungan yang berpengalaman mengelola proyek kebersihan dan kegiatan berbagi.', 'Membangun OSIS yang dekat, tanggap, dan membawa perubahan nyata.', 'OSIS mendengar · Kelas berbagi · Sekolah minim sampah', 2),
  ('03', 'Keisha Anindya', 'Bima Arya Wijaya', 'blue', 'KA', 'Aktif di teater sekolah dan komunitas literasi; terbiasa membangun kolaborasi lintas kelas.', 'Bersama menciptakan lingkungan sekolah yang kreatif dan berprestasi.', 'Festival kreativitas · Teman belajar · Panggung ekspresi', 3)
on conflict (number) do nothing;

insert into public.voters (id, name, class_name, has_voted, token)
values
  ('0012345678', 'Siswa Contoh 1', 'XI IPA 1', false, 'A7K2QX'),
  ('0087654321', 'Siswa Contoh 2', 'XI IPS 2', false, 'B4M9RT')
on conflict (id) do nothing;

-- =====================================================================
-- Fungsi transaksional: mencatat suara secara atomik & anonim
-- =====================================================================
-- Jadwal "YYYY-MM-DDTHH:mm" dibaca sebagai jam WIB (Asia/Jakarta); teks yang
-- tidak bisa dibaca menghasilkan NULL. Lihat juga supabase/status-terjadwal.sql.
create or replace function public.election_schedule_time(p_value text)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
declare
  v text := btrim(coalesce(p_value, ''));
begin
  if v = '' then
    return null;
  end if;
  if v ~ '^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$' then
    return (replace(v, 'T', ' ')::timestamp) at time zone 'Asia/Jakarta';
  end if;
  return v::timestamptz;
exception when others then
  return null;
end;
$$;

-- Surat suara terbuka bila status "active" (Berlangsung), atau "scheduled"
-- (Terjadwal) dan jam database berada di antara Mulai dan Selesai.
-- "draft" dan "closed" selalu tertutup.
create or replace function public.election_is_open()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s record;
  v_start timestamptz;
  v_end timestamptz;
begin
  select status, start_date, end_date into s from public.settings where id = 1;
  if not found then
    return false;
  end if;
  if s.status = 'active' then
    return true;
  end if;
  if s.status <> 'scheduled' then
    return false;
  end if;
  v_start := public.election_schedule_time(s.start_date);
  v_end := public.election_schedule_time(s.end_date);
  if v_start is null or v_end is null or v_end <= v_start then
    return false;
  end if;
  return now() >= v_start and now() < v_end;
end;
$$;

create or replace function public.cast_vote(p_voter_id text, p_candidate_number text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Draft/Ditutup, atau Terjadwal di luar jam Mulai–Selesai, menolak semua
  -- suara, termasuk dari pemilih terdaftar yang belum memakai hak suaranya.
  if not public.election_is_open() then
    raise exception 'election_not_open';
  end if;

  if not exists (select 1 from public.voters where id = p_voter_id) then
    raise exception 'voter_not_found';
  end if;

  if not exists (select 1 from public.candidates where number = p_candidate_number) then
    raise exception 'invalid_candidate';
  end if;

  update public.voters
     set has_voted = true, updated_at = now()
   where id = p_voter_id
     and has_voted = false;

  if not found then
    raise exception 'already_voted';
  end if;

  -- Hanya jumlah per paslon yang bertambah; tidak ada baris per suara.
  insert into public.vote_counts (candidate_number, votes)
  values (p_candidate_number, 1)
  on conflict (candidate_number)
    do update set votes = public.vote_counts.votes + 1;
end;
$$;

grant all privileges on public.votes to service_role;
grant all privileges on public.vote_counts to service_role;
grant execute on function public.cast_vote(text, text) to service_role;
grant execute on function public.election_is_open() to service_role;
grant execute on function public.election_schedule_time(text) to service_role;

-- Reset pemilihan: hapus semua surat suara anonim & kembalikan status pemilih.
-- Klausa WHERE wajib agar lolos proteksi safe-update Supabase.
create or replace function public.reset_votes()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.vote_counts where true;
  delete from public.votes where true;
  update public.voters set has_voted = false where has_voted = true;
end;
$$;

grant execute on function public.reset_votes() to service_role;

-- =====================================================================
-- Batas percobaan yang salah (login admin & NISN + token)
-- =====================================================================
create table if not exists public.auth_failures (
  id bigint generated always as identity primary key,
  key text not null,
  failed_at timestamptz not null default now()
);

create index if not exists auth_failures_key_time on public.auth_failures (key, failed_at);
alter table public.auth_failures enable row level security;
grant all privileges on public.auth_failures to service_role;

create or replace function public.auth_failure_count(p_key text, p_window_seconds int)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
    from public.auth_failures
   where key = p_key
     and failed_at > now() - make_interval(secs => p_window_seconds);
$$;

create or replace function public.auth_failure_record(p_key text, p_window_seconds int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  total int;
begin
  delete from public.auth_failures
   where failed_at < now() - make_interval(secs => p_window_seconds);
  insert into public.auth_failures (key) values (p_key);
  select count(*)::int into total from public.auth_failures where key = p_key;
  return total;
end;
$$;

create or replace function public.auth_failure_clear(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.auth_failures where key = p_key;
$$;

grant execute on function public.auth_failure_count(text, int) to service_role;
grant execute on function public.auth_failure_record(text, int) to service_role;
grant execute on function public.auth_failure_clear(text) to service_role;

-- Hanya server (service role) yang boleh memanggil fungsi-fungsi ini.
revoke execute on function public.cast_vote(text, text) from public, anon, authenticated;
revoke execute on function public.reset_votes() from public, anon, authenticated;
revoke execute on function public.auth_failure_count(text, int) from public, anon, authenticated;
revoke execute on function public.auth_failure_record(text, int) from public, anon, authenticated;
revoke execute on function public.auth_failure_clear(text) from public, anon, authenticated;
revoke execute on function public.election_is_open() from public, anon, authenticated;
revoke execute on function public.election_schedule_time(text) from public, anon, authenticated;
