-- ============================================================================
-- Mileage Optimizer — Europe for Two (Kiki OS Subsystem)
-- Supabase PostgreSQL Schema + Strict Row Level Security (RLS)
--
-- 與 Life Blueprint / Japan Daily Reader 共用您的個人 Supabase 專案：
-- 1. 於 Supabase Dashboard → SQL Editor 執行整份 SQL
-- 2. 嚴格啟用 RLS (auth.uid() = user_id) 並 REVOKE anon 所有權限，私人帳單絕不公開
-- 3. 開啟網頁「Settings → Supabase 跨裝置同步」，使用既有 Kiki OS 帳號登入即可手機／電腦即時同步
-- ============================================================================

create or replace function public.set_mileage_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.mileage_optimizer_states (
  user_id uuid primary key references auth.users (id) on delete cascade,
  schema_version integer not null default 1,
  revision bigint not null default 1,
  device_id text not null default '',
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.mileage_optimizer_states enable row level security;

drop policy if exists "mileage_select_own" on public.mileage_optimizer_states;
create policy "mileage_select_own"
  on public.mileage_optimizer_states for select
  using (auth.uid() = user_id);

drop policy if exists "mileage_insert_own" on public.mileage_optimizer_states;
create policy "mileage_insert_own"
  on public.mileage_optimizer_states for insert
  with check (auth.uid() = user_id);

drop policy if exists "mileage_update_own" on public.mileage_optimizer_states;
create policy "mileage_update_own"
  on public.mileage_optimizer_states for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "mileage_delete_own" on public.mileage_optimizer_states;
create policy "mileage_delete_own"
  on public.mileage_optimizer_states for delete
  using (auth.uid() = user_id);

revoke all on public.mileage_optimizer_states from anon;
grant select, insert, update, delete on public.mileage_optimizer_states to authenticated;

drop trigger if exists trg_mileage_states_updated_at on public.mileage_optimizer_states;
create trigger trg_mileage_states_updated_at
  before update on public.mileage_optimizer_states
  for each row execute function public.set_mileage_updated_at();

alter table public.mileage_optimizer_states replica identity full;
do $$
begin
  alter publication supabase_realtime add table public.mileage_optimizer_states;
exception when duplicate_object then
  null;
end $$;
