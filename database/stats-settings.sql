-- Shared display preferences, scoped to the same owner as activity_days.
-- This migration creates no activity dates and does not change saved scans.
begin;
create or replace function public.valid_activity_thresholds(values_json jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare item jsonb; previous numeric:=0; current_value numeric;
begin
  if values_json is null then return true; end if;
  if jsonb_typeof(values_json)<>'array' or jsonb_array_length(values_json)<>9 then return false; end if;
  for item in select value from jsonb_array_elements(values_json) loop
    if jsonb_typeof(item)<>'number' then return false; end if;
    current_value:=(item#>>'{}')::numeric;
    if current_value<previous or current_value>1e100 then return false; end if;
    previous:=current_value;
  end loop;
  return true;
exception when others then return false;
end $$;

create table if not exists public.activity_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  open_time_percent numeric not null default 65 check(open_time_percent>0 and open_time_percent<=100),
  day_thresholds jsonb check(public.valid_activity_thresholds(day_thresholds)),
  month_thresholds jsonb check(public.valid_activity_thresholds(month_thresholds)),
  revision integer not null default 1 check(revision>0),
  updated_at timestamptz not null default now()
);
alter table public.activity_settings enable row level security;
drop policy if exists own_activity_settings on public.activity_settings;
create policy own_activity_settings on public.activity_settings for select to authenticated
  using ((select public.activity_owner_id())=user_id);
revoke all on public.activity_settings from public,anon,authenticated;
grant select on public.activity_settings to authenticated;
grant select,insert,update,delete on public.activity_settings to service_role;

create or replace function public.save_activity_settings(p_percent numeric,p_day_thresholds jsonb,p_month_thresholds jsonb,p_revision integer)
returns setof public.activity_settings language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=public.activity_owner_id(); current_revision integer;
begin
  if owner_id is null then raise exception 'Sign in to save shared settings.'; end if;
  if p_revision is null or p_revision<0 then raise exception 'Refresh shared settings before saving.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('settings:'||owner_id::text,0));
  select revision into current_revision from public.activity_settings where user_id=owner_id for update;
  if coalesce(current_revision,0)<>p_revision then
    raise exception 'Someone changed the shared settings. Close settings, refresh the page, then review your changes before saving.';
  end if;
  return query insert into public.activity_settings(user_id,open_time_percent,day_thresholds,month_thresholds,revision)
    values(owner_id,p_percent,p_day_thresholds,p_month_thresholds,coalesce(current_revision,0)+1)
    on conflict(user_id) do update set open_time_percent=excluded.open_time_percent,
      day_thresholds=excluded.day_thresholds,month_thresholds=excluded.month_thresholds,
      revision=excluded.revision,updated_at=now() returning *;
end $$;
revoke all on function public.save_activity_settings(numeric,jsonb,jsonb,integer) from public,anon,authenticated;
grant execute on function public.save_activity_settings(numeric,jsonb,jsonb,integer) to authenticated;
commit;
