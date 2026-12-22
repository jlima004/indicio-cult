begin;

create role identity_limit_executor nologin noinherit nosuperuser nocreatedb nocreaterole
  noreplication nobypassrls;
create role identity_limit_client nologin noinherit nosuperuser nocreatedb nocreaterole
  noreplication nobypassrls;
grant identity_limit_executor to current_user with inherit false, set true;

create schema identity_limit;
revoke all on schema identity_limit from public, anon, authenticated, service_role;
grant usage on schema identity_limit to identity_limit_executor, identity_limit_client;

create table identity_limit.buckets (
  purpose text not null check (purpose in ('login', 'signup')),
  dimension text not null check (dimension in ('origin', 'address')),
  digest bytea not null check (octet_length(digest) = 32),
  attempts integer not null default 0 check (attempts >= 0),
  started timestamptz,
  blocked_until timestamptz,
  reservation uuid,
  lease_until timestamptz,
  expires timestamptz not null default clock_timestamp(),
  primary key (purpose, dimension, digest),
  check ((reservation is null) = (lease_until is null))
);
create index identity_limit_expiry on identity_limit.buckets (expires);
alter table identity_limit.buckets enable row level security;
revoke all on identity_limit.buckets from public, anon, authenticated, service_role, identity_limit_client;
grant select, insert, update, delete on identity_limit.buckets to identity_limit_executor;
create policy operate on identity_limit.buckets to identity_limit_executor using (true) with check (true);

grant create on schema identity_limit to identity_limit_executor;
set local role identity_limit_executor;

-- Both row locks are released by the single statement before contacting Auth.
-- Each fresh, database-generated UUID is also the lease version.
create function identity_limit.reserve(p_action text, p_origin bytea, p_address bytea)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  budget identity_limit.buckets%rowtype;
  account identity_limit.buckets%rowtype;
  t timestamptz;
  period interval := case when p_action = 'login' then interval '5 min' else interval '15 min' end;
  cap integer := case when p_action = 'login' then 30 else 5 end;
  ticket uuid;
begin
  if p_action is null or p_action not in ('login','signup')
     or octet_length(p_origin) is distinct from 32 or octet_length(p_address) is distinct from 32
  then return null; end if;

  insert into identity_limit.buckets (purpose, dimension, digest)
    values (p_action, 'origin', p_origin) on conflict do nothing;
  select * into strict budget from identity_limit.buckets
    where purpose = p_action and dimension = 'origin' and digest = p_origin for update;
  if budget.attempts >= cap and budget.expires > clock_timestamp() then return null; end if;

  insert into identity_limit.buckets (purpose, dimension, digest)
    values (p_action, 'address', p_address) on conflict do nothing;
  select * into strict account from identity_limit.buckets
    where purpose = p_action and dimension = 'address' and digest = p_address for update;
  t := clock_timestamp();
  if account.blocked_until > t or account.lease_until > t then return null; end if;

  if budget.started is null or budget.expires <= t then
    budget.started := t;
    budget.attempts := 0;
  end if;
  update identity_limit.buckets
    set started = budget.started, attempts = budget.attempts + 1, expires = budget.started + period
    where purpose = p_action and dimension = 'origin' and digest = p_origin;

  if account.started + interval '15 min' <= t then
    account.started := null;
    account.attempts := 0;
  end if;
  ticket := gen_random_uuid();
  update identity_limit.buckets
    set attempts = account.attempts, started = account.started,
        reservation = ticket, lease_until = t + interval '30 sec',
        blocked_until = case when p_action = 'signup' then t + interval '60 sec' end,
        expires = greatest(account.started + interval '15 min',
          t + case when p_action = 'signup' then interval '60 sec' else interval '30 sec' end)
    where purpose = p_action and dimension = 'address' and digest = p_address;

  -- Bounded, opportunistic expiry. Never wait for locks in reverse order.
  delete from identity_limit.buckets b using (
    select purpose, dimension, digest from identity_limit.buckets where expires <= t
      order by expires limit 16 for update skip locked
  ) old where (b.purpose,b.dimension,b.digest) = (old.purpose,old.dimension,old.digest);
  return ticket;
end $$;

create function identity_limit.finish(p_action text, p_address bytea, p_ticket uuid, p_result text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  account identity_limit.buckets%rowtype;
  t timestamptz;
begin
  if p_result is null or p_result not in ('success','invalid','uncertain')
     or (p_action = 'signup' and p_result = 'invalid') then return false; end if;
  select * into account from identity_limit.buckets where purpose = p_action
    and dimension = 'address' and digest = p_address and reservation = p_ticket for update;
  t := clock_timestamp();
  if not found or account.lease_until <= t then return false; end if;

  if p_action = 'login' then
    if p_result = 'success' or account.started + interval '15 min' <= t then
      account.attempts := 0;
      account.started := null;
    end if;
    if p_result = 'invalid' then
      account.started := coalesce(account.started, t);
      account.attempts := account.attempts + 1;
      account.blocked_until := t + case
        when account.attempts >= 7 then interval '15 min'
        when account.attempts = 6 then interval '5 min'
        when account.attempts = 5 then interval '1 min'
      end;
    end if;
  end if;
  update identity_limit.buckets set attempts = account.attempts, started = account.started,
    blocked_until = account.blocked_until, reservation = null, lease_until = null,
    expires = greatest(t, account.started + interval '15 min', account.blocked_until)
    where purpose = p_action and dimension = 'address' and digest = p_address;
  return true;
end $$;

revoke all on all functions in schema identity_limit from public, anon, authenticated, service_role;
grant execute on function identity_limit.reserve(text, bytea, bytea),
  identity_limit.finish(text, bytea, uuid, text) to identity_limit_client;
reset role;
revoke create on schema identity_limit from identity_limit_executor;
commit;
