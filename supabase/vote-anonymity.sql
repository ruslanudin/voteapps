-- =====================================================================
-- SuaraKita — Kerahasiaan surat suara
-- Jalankan sekali di Supabase: Dashboard → SQL Editor → New query.
-- (Idempotent: aman dijalankan berulang kali. Hasil suara tidak berubah.)
--
-- Masalah: saat memilih, fungsi cast_vote mengisi voters.updated_at dan
-- votes.created_at dengan waktu yang sama persis (satu transaksi), sehingga
-- surat suara "anonim" bisa dicocokkan dengan pemilihnya lewat jam-menit-
-- detik-mikrodetik yang identik.
--
-- Perbaikan: surat suara hanya menyimpan TANGGAL (tanpa jam). Waktu lama
-- yang sudah tersimpan ikut dibulatkan ke tanggal, sehingga suara yang
-- sudah masuk juga tidak bisa lagi dicocokkan lewat waktu.
-- =====================================================================

-- 1) Suara baru: waktu dibulatkan ke awal hari.
alter table public.votes
  alter column created_at set default date_trunc('day', now());

-- 2) Suara lama: hapus jam dari waktu yang sudah tersimpan.
update public.votes
   set created_at = date_trunc('day', created_at)
 where created_at <> date_trunc('day', created_at);

-- 3) Fungsi pencatat suara: tanggal saja yang ditulis ke surat suara.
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

  -- Surat suara anonim: tanpa voter_id dan tanpa jam pemungutan.
  insert into public.votes (candidate_number, created_at)
  values (p_candidate_number, date_trunc('day', now()));
end;
$$;

grant execute on function public.cast_vote(text, text) to service_role;
