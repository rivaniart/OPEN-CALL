-- Rivani Artist Connect: Hardened Supabase Schema & Strict RLS Policies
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

-- Enable Row Level Security (RLS) on ALL tables
alter table public.artist_leads enable row level security;
alter table public.artist_applications enable row level security;
alter table public.artist_activity_logs enable row level security;
alter table public.curator_roles enable row level security;
alter table public.curator_evaluations enable row level security;
alter table public.site_publications enable row level security;
alter table public.curator_sessions enable row level security;

-- Drop any legacy permissive policies
drop policy if exists "Allow portal upsert leads" on public.artist_leads;
drop policy if exists "Allow portal upsert applications" on public.artist_applications;
drop policy if exists "Allow portal insert logs" on public.artist_activity_logs;
drop policy if exists "Allow authenticated read own logs" on public.artist_activity_logs;
drop policy if exists "Allow portal manage curator_roles" on public.curator_roles;
drop policy if exists "Allow portal manage curator_evaluations" on public.curator_evaluations;
drop policy if exists "Allow portal manage site_publications" on public.site_publications;
drop policy if exists "Allow portal manage curator_sessions" on public.curator_sessions;

-- STRICT POLICIES:
-- Leads: Anonymous gate can insert/upsert lead; only owner (after OTP) or Main Curator can read
drop policy if exists "Leads insert anon" on public.artist_leads;
create policy "Leads insert anon" on public.artist_leads
  for insert to anon, authenticated with check (email <> '' and phone <> '');
drop policy if exists "Leads read own or main" on public.artist_leads;
create policy "Leads read own or main" on public.artist_leads
  for select to authenticated using (
    (auth.jwt() ->> 'email') = email or (auth.jwt() ->> 'email') = 'curator@rivaniart.com'
  );
drop policy if exists "Leads update own" on public.artist_leads;
create policy "Leads update own" on public.artist_leads
  for update to authenticated using ((auth.jwt() ->> 'email') = email)
  with check ((auth.jwt() ->> 'email') = email);

-- Applications: Only authenticated owner or active curator can read; only owner can write
drop policy if exists "Apps read own or curator" on public.artist_applications;
create policy "Apps read own or curator" on public.artist_applications
  for select to authenticated using (
    (auth.jwt() ->> 'email') = email
    or (auth.jwt() ->> 'email') = 'curator@rivaniart.com'
    or exists (
      select 1 from public.curator_roles cr
      where cr.email = (auth.jwt() ->> 'email') and cr.active = true
    )
  );
drop policy if exists "Apps insert own" on public.artist_applications;
create policy "Apps insert own" on public.artist_applications
  for insert to authenticated with check ((auth.jwt() ->> 'email') = email);
drop policy if exists "Apps update own" on public.artist_applications;
create policy "Apps update own" on public.artist_applications
  for update to authenticated using ((auth.jwt() ->> 'email') = email)
  with check ((auth.jwt() ->> 'email') = email);

-- Activity Logs: Authenticated user inserts & reads own; Main Curator reads all
drop policy if exists "Logs insert own" on public.artist_activity_logs;
create policy "Logs insert own" on public.artist_activity_logs
  for insert to authenticated with check ((auth.jwt() ->> 'email') = email);
drop policy if exists "Logs read own or main" on public.artist_activity_logs;
create policy "Logs read own or main" on public.artist_activity_logs
  for select to authenticated using (
    (auth.jwt() ->> 'email') = email or (auth.jwt() ->> 'email') = 'curator@rivaniart.com'
  );

-- Curator Roles: Users can only read their own role; ONLY Main Curator can manage roles
drop policy if exists "Roles read own or main" on public.curator_roles;
create policy "Roles read own or main" on public.curator_roles
  for select to authenticated using (
    (auth.jwt() ->> 'email') = email or (auth.jwt() ->> 'email') = 'curator@rivaniart.com'
  );
drop policy if exists "Roles manage main only" on public.curator_roles;
create policy "Roles manage main only" on public.curator_roles
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'curator@rivaniart.com')
  with check ((auth.jwt() ->> 'email') = 'curator@rivaniart.com');

-- Curator Evaluations: Subordinates ONLY read/write their own; Main Curator reads all
drop policy if exists "Evals read own or main" on public.curator_evaluations;
create policy "Evals read own or main" on public.curator_evaluations
  for select to authenticated using (
    (auth.jwt() ->> 'email') = curator_email or (auth.jwt() ->> 'email') = 'curator@rivaniart.com'
  );
drop policy if exists "Evals write own active curator" on public.curator_evaluations;
create policy "Evals write own active curator" on public.curator_evaluations
  for insert to authenticated with check (
    (auth.jwt() ->> 'email') = curator_email
    and exists (
      select 1 from public.curator_roles cr
      where cr.email = (auth.jwt() ->> 'email') and cr.active = true
    )
  );
drop policy if exists "Evals update own active curator" on public.curator_evaluations;
create policy "Evals update own active curator" on public.curator_evaluations
  for update to authenticated using ((auth.jwt() ->> 'email') = curator_email)
  with check ((auth.jwt() ->> 'email') = curator_email);

-- Site Publications: Strictly Main Curator only
drop policy if exists "Publications main only" on public.site_publications;
create policy "Publications main only" on public.site_publications
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'curator@rivaniart.com')
  with check ((auth.jwt() ->> 'email') = 'curator@rivaniart.com');

-- Curator Sessions: Curators write own; Main Curator reads all
drop policy if exists "Sessions read own or main" on public.curator_sessions;
create policy "Sessions read own or main" on public.curator_sessions
  for select to authenticated using (
    (auth.jwt() ->> 'email') = curator_email or (auth.jwt() ->> 'email') = 'curator@rivaniart.com'
  );
drop policy if exists "Sessions insert own" on public.curator_sessions;
create policy "Sessions insert own" on public.curator_sessions
  for insert to authenticated with check ((auth.jwt() ->> 'email') = curator_email);
drop policy if exists "Sessions update own" on public.curator_sessions;
create policy "Sessions update own" on public.curator_sessions
  for update to authenticated using ((auth.jwt() ->> 'email') = curator_email)
  with check ((auth.jwt() ->> 'email') = curator_email);

-- 8. Full Visitor Analytics, IP/Geo, Drop-Offs, Field Refusals & Heatmap
create table if not exists public.visitor_analytics (
  session_id text primary key,
  session_token text default '',
  email text default '',
  phone text default '',
  ip_address text default '',
  city text default '',
  region text default '',
  country text default '',
  timezone text default '',
  isp text default '',
  device_type text default '',
  os text default '',
  browser text default '',
  screen_size text default '',
  referrer text default '',
  utm_source text default '',
  utm_medium text default '',
  utm_campaign text default '',
  current_step text default 'gate',
  max_step_reached text default 'gate',
  furthest_field text default '',
  refused_fields jsonb default '[]'::jsonb,
  click_heatmap jsonb default '[]'::jsonb,
  scroll_depth integer default 0,
  duration_seconds integer default 0,
  exit_status text default 'active',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.visitor_analytics add column if not exists session_token text default '';
alter table public.visitor_analytics enable row level security;

drop policy if exists "Analytics insert anon" on public.visitor_analytics;
drop policy if exists "Analytics update anon" on public.visitor_analytics;
drop policy if exists "Analytics read curators" on public.visitor_analytics;
create policy "Analytics read curators" on public.visitor_analytics
  for select to authenticated using (
    (auth.jwt() ->> 'email') = 'curator@rivaniart.com'
    or exists (
      select 1 from public.curator_roles cr
      where cr.email = (auth.jwt() ->> 'email') and cr.active = true
    )
  );

create or replace function public.upsert_visitor_analytics(
  p_session_id text,
  p_session_token text,
  p_email text default '',
  p_phone text default '',
  p_ip_address text default '',
  p_city text default '',
  p_region text default '',
  p_country text default '',
  p_timezone text default '',
  p_isp text default '',
  p_device_type text default '',
  p_os text default '',
  p_browser text default '',
  p_screen_size text default '',
  p_referrer text default '',
  p_utm_source text default '',
  p_utm_campaign text default '',
  p_current_step text default 'gate',
  p_max_step_reached text default 'gate',
  p_furthest_field text default '',
  p_refused_fields jsonb default '[]'::jsonb,
  p_click_heatmap jsonb default '[]'::jsonb,
  p_scroll_depth integer default 0,
  p_duration_seconds integer default 0,
  p_exit_status text default 'active'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(trim(p_session_id), '') = '' or coalesce(trim(p_session_token), '') = '' then
    return;
  end if;

  insert into public.visitor_analytics (
    session_id, session_token, email, phone, ip_address, city, region, country, timezone, isp,
    device_type, os, browser, screen_size, referrer, utm_source, utm_campaign,
    current_step, max_step_reached, furthest_field, refused_fields, click_heatmap,
    scroll_depth, duration_seconds, exit_status, updated_at
  )
  values (
    p_session_id, p_session_token, coalesce(p_email, ''), coalesce(p_phone, ''), coalesce(p_ip_address, ''),
    coalesce(p_city, ''), coalesce(p_region, ''), coalesce(p_country, ''), coalesce(p_timezone, ''), coalesce(p_isp, ''),
    coalesce(p_device_type, ''), coalesce(p_os, ''), coalesce(p_browser, ''), coalesce(p_screen_size, ''),
    coalesce(p_referrer, ''), coalesce(p_utm_source, ''), coalesce(p_utm_campaign, ''),
    coalesce(p_current_step, 'gate'), coalesce(p_max_step_reached, 'gate'), coalesce(p_furthest_field, ''),
    coalesce(p_refused_fields, '[]'::jsonb), coalesce(p_click_heatmap, '[]'::jsonb),
    coalesce(p_scroll_depth, 0), coalesce(p_duration_seconds, 0), coalesce(p_exit_status, 'active'), now()
  )
  on conflict (session_id) do update
  set
    email = excluded.email,
    phone = excluded.phone,
    ip_address = excluded.ip_address,
    city = excluded.city,
    region = excluded.region,
    country = excluded.country,
    timezone = excluded.timezone,
    isp = excluded.isp,
    device_type = excluded.device_type,
    os = excluded.os,
    browser = excluded.browser,
    screen_size = excluded.screen_size,
    referrer = excluded.referrer,
    utm_source = excluded.utm_source,
    utm_campaign = excluded.utm_campaign,
    current_step = excluded.current_step,
    max_step_reached = excluded.max_step_reached,
    furthest_field = excluded.furthest_field,
    refused_fields = excluded.refused_fields,
    click_heatmap = excluded.click_heatmap,
    scroll_depth = excluded.scroll_depth,
    duration_seconds = excluded.duration_seconds,
    exit_status = excluded.exit_status,
    updated_at = now()
  where public.visitor_analytics.session_token = p_session_token;
end;
$$;

revoke all on function public.upsert_visitor_analytics(
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, jsonb, integer, integer, text
) from public;
grant execute on function public.upsert_visitor_analytics(
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, jsonb, integer, integer, text
) to anon, authenticated;
