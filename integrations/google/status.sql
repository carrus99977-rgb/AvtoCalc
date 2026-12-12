-- Изолированное состояние. Ни одной записи в cars, историю, снимки или журнал исходного экспорта.
create schema if not exists avtocalc_internal;
revoke all on schema avtocalc_internal from public, anon, authenticated;
create table avtocalc_internal.copy_state(
  owner_id uuid primary key references auth.users(id) on delete cascade,
  view_checked timestamptz, view_written timestamptz, view_version text,
  archive_key_hash text unique check (archive_key_hash ~ '^[0-9a-f]{64}$'),
  archive_at timestamptz, archive_day date, archive_digest text,
  pending_digest text, pending_day date, requested_at timestamptz
);
alter table avtocalc_internal.copy_state enable row level security;
revoke all on avtocalc_internal.copy_state from public, anon, authenticated, service_role;

-- Ограниченный набор полей без заметок, полной истории и VIN.
create function avtocalc_internal.rows_for_view(p_owner uuid)
returns jsonb language sql stable set search_path='' as $$
with cards as (
 select c.id,c.data d,c.updated_at,c.data->>'status' stage from public.cars c
 where c.user_id=p_owner and not(c.data?'deletedAt')
), costs as (
 select c.id,e.category,e.amount_rub rub,e.no_rate or e.amount is null or e.amount<=0
   or e.currency is null or e.currency not in ('RUB','USD','EUR') bad
 from cards c join public.sheets_expenses(p_owner) e on e.car_id=c.id
 union all
 select c.id,x->>'category',a.amount*r.rate,
    a.amount is null or a.amount<=0 or r.rate is null or r.rate<=0
 from cards c cross join lateral jsonb_array_elements(c.d->'entries') x
 cross join lateral (select public.ac_num(x->>'amount') amount,x->>'currency' cur) a
 cross join lateral (select case
    when a.cur='RUB' then 1
    when a.cur in ('USD','EUR') and public.ac_num(x->>'rate')>0 then public.ac_num(x->>'rate')
    when a.cur in ('USD','EUR') then public.ac_num(coalesce(c.d->'rates'->>a.cur,
      case a.cur when 'EUR' then c.d->>'eurRate' else c.d->>'usdRate' end))
    end rate) r
 where c.stage='estimate'
), bucket as (
 select id, case category when 'car_price' then 1 when 'logistics' then 2 when 'customs' then 3
   when 'util_fee' then 4 else 5 end i, rub, bad from costs
), totals as (
 select id, bool_or(bad) bad, sum(rub) cost,
   array[sum(rub) filter(where i=1),sum(rub) filter(where i=2),sum(rub) filter(where i=3),
         sum(rub) filter(where i=4),sum(rub) filter(where i=5)] parts
 from bucket group by id
)
select coalesce(jsonb_agg(jsonb_build_object(
 'id',c.id,'name',c.d->>'name','status',c.stage,
 'cost',case when t.bad=false then coalesce(v.cost_rub,t.cost) end,
 'parts',case when t.bad=false then t.parts end,
 'price',case when c.stage='sold' then v.revenue_rub else public.ac_num(c.d->>'askPrice') end,
 'updated',c.updated_at)
 order by case c.stage when 'stock' then 1 when 'transit' then 2 when 'sold' then 3 else 4 end,
 c.updated_at desc,c.id),'[]'::jsonb)
from cards c left join totals t on t.id=c.id left join public.sheets_vehicles(p_owner) v on v.car_id=c.id
$$;
revoke all on function avtocalc_internal.rows_for_view(uuid) from public,anon,authenticated;

create function public.avtocalc_copy_exchange(p_action text, p_token text, p_digest text default '', p_written boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid; payload jsonb; digest text; today date:=(now() at time zone 'Europe/Moscow')::date;
begin
 if length(coalesce(p_token,'')) not between 24 and 200 then return null; end if;
 if p_action in ('overview','confirm_view') then
   u:=public.sheets_token_user(p_token);
   if u is null then return null; end if;
   payload:=avtocalc_internal.rows_for_view(u);
   digest:=encode(sha256(convert_to(payload::text,'UTF8')),'hex');
   if p_action='overview' then
      return jsonb_build_object('version',digest,'rows',payload);
   end if;
   if p_digest is distinct from digest then return jsonb_build_object('ok',false); end if;
   insert into avtocalc_internal.copy_state as s(owner_id,view_checked,view_written,view_version)
   values(u,now(),case when p_written then now() end,digest)
   on conflict(owner_id) do update set view_checked=now(),view_version=digest,
     view_written=case when p_written then now() else s.view_written end;
   return jsonb_build_object('ok',true);
 end if;
 if p_action not in ('archive','confirm_archive') or p_action is null then return null; end if;
 -- Отдельный ключ архива. Токен таблицы не даёт доступ к архивам.
 select s.owner_id into u from avtocalc_internal.copy_state s
   where s.archive_key_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') for update;
 if u is null then return null; end if;
 if p_action='confirm_archive' then
   update avtocalc_internal.copy_state set archive_at=now(),archive_day=today,archive_digest=p_digest,
     pending_digest=null,pending_day=null
   where owner_id=u and pending_digest=p_digest and pending_day=today and requested_at>now()-interval '30 min';
   return jsonb_build_object('ok',found);
 end if;
 if exists(select from avtocalc_internal.copy_state where owner_id=u and archive_day=today) then
   return jsonb_build_object('done',true);
 end if;
 select jsonb_build_object('version',2,'exported',now(),'day',today,
  'warehouse',coalesce(jsonb_agg(data order by id) filter(where not(data?'deletedAt')),'[]'::jsonb),
  'removed',coalesce(jsonb_agg(data order by id) filter(where data?'deletedAt'),'[]'::jsonb),
  'changes',(select coalesce(jsonb_agg(to_jsonb(h)-'user_id' order by hist_id),'[]'::jsonb)
             from public.cars_history h where h.user_id=u))
 into payload from public.cars where user_id=u;
 digest:=encode(sha256(convert_to(payload::text,'UTF8')),'hex');
 update avtocalc_internal.copy_state set pending_digest=digest,pending_day=today,requested_at=now() where owner_id=u;
 return jsonb_build_object('day',today,'content',payload::text,'digest',digest);
end $$;
revoke all on function public.avtocalc_copy_exchange(text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.avtocalc_copy_exchange(text,text,text,boolean) to service_role;

create function public.avtocalc_copy_status() returns jsonb
language sql stable security definer set search_path='' as $$
with me as (select auth.uid() as uid), last_run as (
 select r.at,r.ok from public.sheets_sync_runs r,me where r.user_id=me.uid order by r.at desc limit 1
)
select jsonb_build_object('now',now(),'verified',s.view_checked,'written',s.view_written,
  'backup',s.archive_at,'configured',s.archive_key_hash is not null,
  'snapshot',(select max(taken_on) from public.cars_snapshots c where c.user_id=m.uid),
  'exported',r.at,'ok',r.ok,
  'pending',exists(select from public.cars_history h where h.user_id=m.uid and h.changed_at>least(r.at,s.view_checked)),
  'connected',exists(select from public.sheets_sync_tokens t where t.user_id=m.uid and t.revoked_at is null))
from me m left join avtocalc_internal.copy_state s on s.owner_id=m.uid left join last_run r on true
where m.uid is not null
$$;
revoke all on function public.avtocalc_copy_status() from public,anon;
grant execute on function public.avtocalc_copy_status() to authenticated;
