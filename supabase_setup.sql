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

-- 4. Curator Roles Table (Main Curator assigns Subordinate Curators by email)
create table if not exists public.curator_roles (
  email text primary key,
  role text not null check (role in ('main', 'subordinate')),
  assigned_by text,
  active boolean default true,
  created_at timestamptz default now()
);

insert into public.curator_roles (email, role, assigned_by, active)
values ('curator@rivaniart.com', 'main', 'system', true)
on conflict (email) do nothing;

-- 5. Curator Evaluations Table (1-5 Rating, Rivani Main vs NewVoices, Notes)
create table if not exists public.curator_evaluations (
  id bigint generated always as identity primary key,
  ref_id text not null,
  curator_email text not null,
  rating integer check (rating between 1 and 5),
  destination text default 'undecided',
  notes text default '',
  updated_at timestamptz default now(),
  unique(ref_id, curator_email)
);

-- 6. Website Publications Log (Rivani Main & NewVoices auto-upload log)
create table if not exists public.site_publications (
  id bigint generated always as identity primary key,
  ref_id text not null,
  artist_email text,
  target_site text not null,
  published_by text not null,
  status text default 'queued',
  response_summary text,
  payload_json jsonb default '{}'::jsonb,
  published_at timestamptz default now()
);

alter table public.curator_roles enable row level security;
alter table public.curator_evaluations enable row level security;
alter table public.site_publications enable row level security;

drop policy if exists "Allow portal manage curator_roles" on public.curator_roles;
create policy "Allow portal manage curator_roles" on public.curator_roles
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow portal manage curator_evaluations" on public.curator_evaluations;
create policy "Allow portal manage curator_evaluations" on public.curator_evaluations
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow portal manage site_publications" on public.site_publications;
create policy "Allow portal manage site_publications" on public.site_publications
  for all to anon, authenticated using (true) with check (true);

-- 7. Curator Sessions & Work Done Log
create table if not exists public.curator_sessions (
  session_id text primary key,
  curator_email text not null,
  role text not null,
  login_time timestamptz default now(),
  last_active_at timestamptz default now(),
  duration_seconds integer default 0,
  ratings_count integer default 0,
  notes_count integer default 0,
  work_summary text default ''
);

alter table public.curator_sessions enable row level security;

drop policy if exists "Allow portal manage curator_sessions" on public.curator_sessions;
create policy "Allow portal manage curator_sessions" on public.curator_sessions
  for all to anon, authenticated using (true) with check (true);
