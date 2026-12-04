-- Yapılacaklar sistemi — Supabase veritabanı kurulumu
-- Supabase panelinde: SQL Editor → New query → bu dosyanın tamamını yapıştır → Run

-- 1) Kullanıcı profilleri (isimler)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now()
);

-- 2) Görevler
--  scope:     'day' | 'week' | 'month'
--  recurring: true  → her gün / her hafta / her ay tekrarlar; period_start = başlangıç günü
--             false → sadece o gün / o hafta / o ay; period_start = gün / haftanın Pazartesi'si / ayın 1'i
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  scope text not null check (scope in ('day', 'week', 'month')),
  recurring boolean not null default false,
  period_start date not null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles(id) on delete set null
);

-- 3) Tamamlamalar (tik'ler). Her görev her dönemde en fazla bir kez tamamlanır.
create table if not exists public.completions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  period_start date not null,
  completed_on date not null,
  completed_by uuid references public.profiles(id) on delete set null default auth.uid(),
  completed_at timestamptz not null default now(),
  unique (task_id, period_start)
);
create index if not exists completions_period_idx on public.completions (period_start);

-- Yeni kayıt olan kullanıcı için otomatik profil
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Güvenlik: sadece giriş yapmış kullanıcılar erişebilir. Giriş yapan herkes görev ekleyip düzenleyebilir.
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.completions enable row level security;

drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select to authenticated using (true);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "tasks_all" on public.tasks;
create policy "tasks_all" on public.tasks for all to authenticated using (true) with check (true);

drop policy if exists "completions_read" on public.completions;
create policy "completions_read" on public.completions for select to authenticated using (true);
drop policy if exists "completions_insert" on public.completions;
create policy "completions_insert" on public.completions for insert to authenticated
  with check (completed_by = auth.uid());
drop policy if exists "completions_delete" on public.completions;
create policy "completions_delete" on public.completions for delete to authenticated using (true);

-- Tablo erişim izinleri (proje "otomatik API erişimi" kapalı açıldıysa gerekli)
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, delete on public.completions to authenticated;

-- Canlı güncelleme: biri tik atınca diğerlerinin ekranı da yenilensin
do $$
begin
  begin
    alter publication supabase_realtime add table public.tasks;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.completions;
  exception when duplicate_object then null;
  end;
end $$;
