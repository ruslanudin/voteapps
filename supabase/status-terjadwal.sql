-- =====================================================================
-- SuaraKita — Status "Terjadwal" (buka & tutup otomatis sesuai jadwal)
-- Jalankan sekali di Supabase: Dashboard → SQL Editor → New query.
-- (Idempotent: aman dijalankan berulang kali. Hasil suara tidak berubah.)
--
-- Status pemilihan:
--   draft      Draft        — tidak pernah dibuka.
--   scheduled  Terjadwal    — terbuka hanya antara jam Mulai dan Selesai (WIB),
--                             menurut jam server database.
--   active     Berlangsung  — dibuka manual oleh panitia.
--   closed     Ditutup      — ditutup manual oleh panitia (selalu menang).
--
-- Aman dijalankan saat pemilihan berlangsung: status yang sedang dipakai
-- (draft/active/closed) tidak berubah, jumlah suara tidak disentuh, dan
-- pemilih yang menekan "kirim" pada saat yang sama hanya menunggu sebentar.
-- =====================================================================

begin;

-- 1) Izinkan nilai status baru "scheduled".
--    Nama batasan bawaan adalah settings_status_check, tetapi semua batasan
--    CHECK pada kolom status dicari agar tetap berhasil bila namanya berbeda.
do $$
declare
  c record;
begin
  for c in
    select con.conname
      from pg_constraint con
      join pg_attribute att
        on att.attrelid = con.conrelid
       and att.attnum = any (con.conkey)
     where con.conrelid = 'public.settings'::regclass
       and con.contype = 'c'
       and att.attname = 'status'
  loop
    execute format('alter table public.settings drop constraint %I', c.conname);
  end loop;
end;
$$;

alter table public.settings
  add constraint settings_status_check
  check (status in ('draft', 'scheduled', 'active', 'closed'));

-- 2) Membaca teks jadwal "YYYY-MM-DDTHH:mm" sebagai jam WIB (Asia/Jakarta).
--    Teks yang sudah membawa zona waktu ("Z" / "+07:00") tetap dihormati.
--    Teks yang tidak bisa dibaca menghasilkan NULL (pemilihan tidak dibuka).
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

-- 3) Apakah surat suara terbuka sekarang? Satu sumber kebenaran untuk
--    fungsi pencatat suara. Memakai jam database (now()), bukan jam perangkat.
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
    return false;  -- draft & closed selalu tertutup
  end if;
  v_start := public.election_schedule_time(s.start_date);
  v_end := public.election_schedule_time(s.end_date);
  if v_start is null or v_end is null or v_end <= v_start then
    return false;  -- jadwal tidak lengkap/tidak masuk akal: jangan dibuka
  end if;
  return now() >= v_start and now() < v_end;
end;
$$;

-- 4) Pencatat suara: sama persis dengan versi sebelumnya (hanya jumlah per
--    paslon, tanpa baris per suara), kecuali pemeriksaan status kini memakai
--    election_is_open() sehingga status Terjadwal ikut dihormati.
create or replace function public.cast_vote(p_voter_id text, p_candidate_number text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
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

  insert into public.vote_counts (candidate_number, votes)
  values (p_candidate_number, 1)
  on conflict (candidate_number)
    do update set votes = public.vote_counts.votes + 1;
end;
$$;

-- Hanya server (service role) yang boleh memanggil fungsi-fungsi ini.
grant execute on function public.cast_vote(text, text) to service_role;
grant execute on function public.election_is_open() to service_role;
grant execute on function public.election_schedule_time(text) to service_role;
revoke execute on function public.cast_vote(text, text) from public, anon, authenticated;
revoke execute on function public.election_is_open() from public, anon, authenticated;
revoke execute on function public.election_schedule_time(text) from public, anon, authenticated;

commit;
