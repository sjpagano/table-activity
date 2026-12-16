-- LOCAL TEST DATABASE ONLY. Never run fixture scripts on the hosted project.
begin;
do $$begin
  assert current_setting('table_activity.local_test',true)='on', 'Use the local database test runner';
end $$;
insert into auth.users(id,email) values('11111111-1111-4111-8111-111111111111','activity-test-a@example.invalid');
-- A day saved before the rule existed.
alter table public.activity_days disable trigger no_future_activity_date;
insert into public.activity_days(user_id,date,rows,times,grid) values('11111111-1111-4111-8111-111111111111','2199-03-21','["3"]','["11a"]','[[true]]');
alter table public.activity_days enable trigger no_future_activity_date;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare today date:=(now() at time zone 'America/Los_Angeles')::date; item text:='{"date":"%s","rows":["3"],"times":["11a"],"grid":[[true]],"expected_revision":0}';
begin
  perform public.save_activity_batch(('['||format(item,today)||']')::jsonb);
  begin
    perform public.save_activity_batch(('['||format(item,today-1)||','||format(item,today+1)||']')::jsonb);
    raise exception 'Tomorrow was accepted';
  exception when check_violation then
    assert sqlerrm like '%is in the future%', 'The reason must be readable';
  end;
  assert (select count(*)=2 from public.activity_days), 'A refused date must roll back its whole batch';
  begin
    perform public.save_activity_batch('[{"date":"2199-03-21","rows":["3"],"times":["11a"],"grid":[[false]],"expected_revision":1}]');
    raise exception 'An existing future day was resaved';
  exception when check_violation then null;
  end;
  perform public.archive_activity_day('2199-03-21',1,true);
end $$;
reset role;
do $$begin
  begin
    update public.activity_days set date='2199-01-01' where date='2199-03-21';
    raise exception 'The administrator moved a day into the future';
  exception when check_violation then null;
  end;
  update public.activity_days set date='2025-03-21' where date='2199-03-21';
  assert (select count(*)=0 from public.activity_days where date>current_date+1), 'A future day can be corrected';
end $$;
set local role anon;
do $$begin
  assert public.keep_alive(), 'The keep-awake check must work signed out';
  begin perform 1 from public.activity_days; raise exception 'Signed-out read succeeded'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: future dates refused for app and administrator, batches atomic, old future days archivable and correctable, keep-awake check exposes no data.' as verification;
