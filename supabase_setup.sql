-- Rivani Artist Connect: Supabase Schema & Policies
-- Paste and run this in your Supabase Dashboard -> SQL Editor

-- 1. Leads Table (Captures Email + Phone even if application is incomplete)
create table if not exists public.artist_leads (
  email text primary key,
  phone text not null,
  otp_requested boolean default false,
  otp_verified boolean default false,
  status text default 'started',
  first_seen_at timestamptz default now(),
  last_seen_at timestamptz default now()
);

-- 2. Applications Table (Latest form snapshot & submission status per artist)
create table if not exists public.artist_applications (
  email text primary key,
  phone text,
  artist_name text,
  ref_id text,
  current_step integer default 1,
  otp_verified boolean default false,
  submission_count integer default 0,
  form_snapshot jsonb default '{}'::jsonb,
  updated_at timestamptz default now()
);

-- 3. Activity Logs Table (Logs every page/field change made by an artist)
create table if not exists public.artist_activity_logs (
  id bigint generated always as identity primary key,
  email text not null,
  phone text,
  step integer,
  event_type text not null,
  changed_summary text,
  snapshot_json jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

-- Enable Row Level Security (RLS)
alter table public.artist_leads enable row level security;
alter table public.artist_applications enable row level security;
alter table public.artist_activity_logs enable row level security;

-- Public Portal Policies (Allows anonymous/authenticated portal inserts & upserts)
drop policy if exists "Allow portal upsert leads" on public.artist_leads;
create policy "Allow portal upsert leads" on public.artist_leads
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow portal upsert applications" on public.artist_applications;
create policy "Allow portal upsert applications" on public.artist_applications
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow portal insert logs" on public.artist_activity_logs;
create policy "Allow portal insert logs" on public.artist_activity_logs
  for insert to anon, authenticated with check (true);

drop policy if exists "Allow authenticated read own logs" on public.artist_activity_logs;
create policy "Allow authenticated read own logs" on public.artist_activity_logs
  for select to authenticated using (auth.jwt() ->> 'email' = email);
