-- LOCAL TEST DATABASE ONLY. Fixture users are rolled back; no activity dates.
begin;
do $$begin
  if current_setting('table_activity.local_test',true) is distinct from 'on' then
    raise exception 'Use the local database test runner';
  end if;
end $$;
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','settings-owner@example.invalid'),
 ('22222222-2222-4222-8222-222222222222','settings-member@example.invalid'),
 ('33333333-3333-4333-8333-333333333333','settings-unrelated@example.invalid');
insert into activity_private.account_access(member_id,owner_id) values
 ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select * from public.save_activity_settings(65,null,null,0);
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$begin
  assert (select open_time_percent=65 and revision=1 from public.activity_settings), 'Shared login must read the owner settings';
  begin
    update public.activity_settings set open_time_percent=99;
    raise exception 'Direct write succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
select * from public.save_activity_settings(50,'[1,2,3,4,5,6,7,8,9]','[0,1,1,3,4,5,6,7,8]',1);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$begin
  assert (select open_time_percent=50 and revision=2 and day_thresholds->>0='1' from public.activity_settings), 'Owner must see changes by shared login';
  begin
    perform public.save_activity_settings(75,null,null,1);
    raise exception 'Stale revision accepted';
  exception when raise_exception then if sqlerrm not like 'Someone changed%' then raise; end if; end;
  begin
    perform public.save_activity_settings(101,null,null,2);
    raise exception 'Invalid percentage accepted';
  exception when check_violation then null; end;
  begin
    perform public.save_activity_settings(65,'[1,2,3,4,5,6,7,9,8]',null,2);
    raise exception 'Unsorted cutoffs accepted';
  exception when check_violation then null; end;
  assert (select revision=2 from public.activity_settings), 'Failed saves must be atomic';
end $$;
select * from public.save_activity_settings(65,null,null,2);
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$begin assert (select count(*)=0 from public.activity_settings), 'Other logins must be isolated'; end $$;
select * from public.save_activity_settings(80,null,null,0);
reset role;
do $$begin
  assert (select count(*)=2 from public.activity_settings), 'One settings record per owner';
  assert (select count(*)=0 from public.activity_days), 'Settings must never create test dates';
  assert not has_table_privilege('anon','public.activity_settings','SELECT'), 'Anonymous reads denied';
  assert not has_function_privilege('anon','public.save_activity_settings(numeric,jsonb,jsonb,integer)','EXECUTE'), 'Anonymous writes denied';
  assert not has_table_privilege('authenticated','public.activity_settings','DELETE'), 'Direct deletes denied';
end $$;
rollback;
select 'PASS: shared settings, owner isolation, validation, stale revisions, atomic saves, defaults and anonymous denial. Local fixtures rolled back.' as verification;
