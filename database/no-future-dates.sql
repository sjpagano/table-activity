-- Run once in the Supabase SQL Editor. Safe to run again. Changes no saved days.
-- 1. Refuses any activity date after today, from the app, the dashboard or a script.
-- 2. Adds a harmless check that .github/workflows/keep-supabase-awake.yml calls.
begin;
create or replace function public.reject_future_activity_date()
returns trigger language plpgsql set search_path='' as $$
begin
  -- "Today" is the venue's day. Supabase itself runs on UTC, which is hours ahead.
  if new.date>(now() at time zone 'America/Los_Angeles')::date then
    raise exception 'The date % is in the future. Correct it before saving.',to_char(new.date,'FMMM/FMDD/YYYY') using errcode='check_violation';
  end if;
  return new;
end $$;
revoke all on function public.reject_future_activity_date() from public,anon,authenticated;
-- Limited to inserts and date changes so a future day saved before this rule can still be archived or corrected.
drop trigger if exists no_future_activity_date on public.activity_days;
create trigger no_future_activity_date before insert or update of date on public.activity_days
  for each row execute function public.reject_future_activity_date();

-- Returns only "true". It reads no activity and needs no sign-in.
create or replace function public.keep_alive()
returns boolean language sql stable set search_path='' as $$ select true $$;
revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon,authenticated;
notify pgrst,'reload schema';
commit;

-- Future days saved before this rule. No rows means there are none.
-- same_marks_as lists an earlier year whose sheet for that day has identical marks.
select f.date,trim(to_char(f.date,'Day')) as weekday,f.archived,f.source_name,f.updated_at,
  (select count(*) from jsonb_array_elements(f.grid) r,jsonb_array_elements(r.value) c where c.value='true'::jsonb) as x_count,
  (select string_agg(d.date::text,', ' order by d.date) from public.activity_days d where d.user_id=f.user_id and d.date<f.date
    and to_char(d.date,'MM-DD')=to_char(f.date,'MM-DD') and d.grid=f.grid and d.rows=f.rows and d.times=f.times) as same_marks_as
from public.activity_days f
where f.date>(now() at time zone 'America/Los_Angeles')::date order by f.date;
