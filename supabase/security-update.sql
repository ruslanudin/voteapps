-- =====================================================================
-- SuaraKita — Pembaruan keamanan (penghitung suara & batas percobaan)
-- Jalankan sekali di Supabase: Dashboard → SQL Editor → New query.
-- (Idempotent: aman dijalankan berulang kali. Hasil suara tidak berubah.)
--
-- PENTING: jalankan SETELAH versi aplikasi yang membaca tabel vote_counts
-- sudah tayang di Vercel. Aplikasi versi lama hanya membaca tabel votes,
-- sehingga realcount-nya akan tampak kosong bila file ini dijalankan lebih dulu.
--
-- 1) Penghitung suara per paslon (vote_counts)
--    Sebelumnya setiap suara disimpan sebagai satu baris di tabel votes.
--    Urutan baris itu mengikuti urutan siswa memilih, sehingga bisa
--    dicocokkan dengan pemilih. Sekarang hanya JUMLAH per paslon yang
--    disimpan. Baris lama dipindahkan menjadi jumlah lalu dihapus.
--
-- 2) Batas percobaan yang salah (auth_failures)
--    Login admin dan verifikasi NISN + token dibatasi agar token tidak bisa
--    ditebak berulang-ulang.
--
-- Aman dijalankan saat pemilihan berlangsung: semua langkah berjalan dalam
-- satu transaksi, dan pemilih yang menekan "kirim" pada saat yang sama hanya
-- menunggu sepersekian detik.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1) Penghitung suara
-- ---------------------------------------------------------------------
create table if not exists public.vote_counts (
  candidate_number text primary key,
  votes bigint not null default 0 check (votes >= 0)
);

alter table public.vote_counts enable row level security;
grant all privileges on public.vote_counts to service_role;

-- Kunci tabel votes selama pemindahan agar tidak ada suara yang terlewat.
lock table public.votes in exclusive mode;

insert into public.vote_counts (candidate_number, votes)
select candidate_number, count(*)
  from public.votes
 group by candidate_number
on conflict (candidate_number)
  do update set votes = public.vote_counts.votes + excluded.votes;

delete from public.votes where true;

-- Pencatat suara: tandai pemilih sudah memilih, lalu tambah jumlah paslon.
-- Tidak ada lagi baris per suara yang bisa diurutkan.
create or replace function public.cast_vote(p_voter_id text, p_candidate_number text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.settings where id = 1 and status = 'active') then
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

  insert into public.vote_counts (candidate_number, votes)
  values (p_candidate_number, 1)
  on conflict (candidate_number)
    do update set votes = public.vote_counts.votes + 1;
end;
$$;

grant execute on function public.cast_vote(text, text) to service_role;

-- Reset pemilihan: kosongkan penghitung, sisa surat suara lama, dan status pemilih.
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

-- ---------------------------------------------------------------------
-- 2) Batas percobaan yang salah
-- ---------------------------------------------------------------------
-- Kunci berisi hash (NISN atau IP admin), bukan nomor aslinya.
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
  -- Catatan lama dibersihkan agar tabel tidak terus membesar.
  delete from public.auth_failures
   where failed_at < now() - make_interval(secs => p_window_seconds);

  insert into public.auth_failures (key) values (p_key);

  select count(*)::int into total
    from public.auth_failures
   where key = p_key;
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

-- Fungsi tidak boleh dipanggil lewat anon key: hanya server (service role)
-- yang boleh mencatat suara, mereset, atau mengubah batas percobaan.
revoke execute on function public.cast_vote(text, text) from public, anon, authenticated;
revoke execute on function public.reset_votes() from public, anon, authenticated;
revoke execute on function public.auth_failure_count(text, int) from public, anon, authenticated;
revoke execute on function public.auth_failure_record(text, int) from public, anon, authenticated;
revoke execute on function public.auth_failure_clear(text) from public, anon, authenticated;

commit;
