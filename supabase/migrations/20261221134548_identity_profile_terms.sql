begin;

create role identity_executor nologin noinherit nosuperuser nocreatedb nocreaterole
  noreplication nobypassrls;
grant identity_executor to current_user with inherit false, set true;
create schema identity_private;
revoke all on schema identity_private from public, anon, authenticated, service_role;
grant usage on schema identity_private to authenticated, identity_executor;


-- No cascade: retain references until H05 defines erasure.
create table identity_private.profiles (
  user_id uuid primary key references auth.users(id),
  display_name text not null check (
    char_length(display_name) between 1 and 100
    and display_name = btrim(display_name, U&' \00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
    and display_name !~ '[[:cntrl:]]'
  ),
  completed_at timestamptz not null default clock_timestamp()
);
alter table identity_private.profiles enable row level security;

create table identity_private.terms_acceptances (
  user_id uuid references identity_private.profiles(user_id),
  terms_version text check (terms_version <> ''),
  accepted_at timestamptz not null default clock_timestamp(),
  primary key (user_id, terms_version)
);
alter table identity_private.terms_acceptances enable row level security;

revoke all on all tables in schema identity_private from public, anon, authenticated, service_role;
grant select (user_id, display_name), insert (user_id, display_name)
  on identity_private.profiles to identity_executor;
grant select (user_id, terms_version), insert (user_id, terms_version)
  on identity_private.terms_acceptances to identity_executor;

grant create on schema identity_private to identity_executor;
set local role identity_executor;

create function identity_private.terms() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('version', 'teste-c02-v1',
    'body', 'Termos de teste v1. Aceito participar da demonstração com dados sintéticos.')
$$;

-- H-I01: postgres cannot delegate USAGE on auth here. Even with column grants,
-- RLS hides session state. No proof until an authorized source is available.
create function identity_private.session_evidence()
returns table (
  user_id uuid, session_id uuid, started_at timestamptz, expires_at timestamptz,
  active boolean, unblocked boolean, method text, mailbox_proven boolean,
  sole_email_identity boolean
)
language sql volatile set search_path = '' as $$
  select null::uuid, null::uuid, null::timestamptz, null::timestamptz,
         null::boolean, null::boolean, null::text, null::boolean, null::boolean
  where false
$$;

create function identity_private.subject() returns uuid
language sql volatile set search_path = '' as $$
  with context as materialized (
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb as claims,
           clock_timestamp() as checked
  )
  select (
    select e.user_id from identity_private.session_evidence() e
    where e.user_id = (c.claims->>'sub')::uuid
      and e.session_id = (c.claims->>'session_id')::uuid
      and e.started_at <= c.checked and e.started_at > c.checked - interval '720 hours'
      and (e.expires_at is null or e.expires_at > c.checked)
      and e.active and e.unblocked and e.method = 'password'
      and e.mailbox_proven and e.sole_email_identity
  )
  from context c
  where c.claims->>'role' = 'authenticated'
    and c.claims->'is_anonymous' = 'false'::jsonb
    and (c.claims->>'exp')::bigint > extract(epoch from c.checked)
$$;

create function identity_private.situation() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  titular uuid := identity_private.subject();
  terms jsonb := identity_private.terms();
begin
  if titular is null then return null; end if;
  return terms || jsonb_build_object('eligible', exists (
    select from identity_private.terms_acceptances
    where user_id = titular and terms_version = terms->>'version'
  ));
end
$$;

create function identity_private.profile() returns text
language sql volatile security definer set search_path = '' as $$
  select display_name from identity_private.profiles
  where user_id = identity_private.subject()
$$;

create function identity_private.complete(p_version text, p_accepted boolean, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  titular uuid := identity_private.subject();
  revision text;
  first_completion boolean := false;
  normalized text := btrim(p_name, U&' \00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
begin
  if titular is null or p_accepted is not true then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(titular::text, 0));
  if identity_private.subject() is distinct from titular then return null; end if;
  revision := identity_private.terms()->>'version';
  if p_version is distinct from revision then return 'present_again'; end if;

  -- Every profile has an acceptance. Only inspect keys, never a pending name.
  if exists (select from identity_private.terms_acceptances
             where user_id = titular and terms_version = revision) then
    return 'unchanged';
  end if;
  if not exists (select from identity_private.terms_acceptances where user_id = titular) then
    if normalized is null or char_length(normalized) not between 1 and 100
       or normalized ~ '[[:cntrl:]]' then return null; end if;
    insert into identity_private.profiles(user_id, display_name) values (titular, normalized);
    first_completion := true;
  end if;
  insert into identity_private.terms_acceptances(user_id, terms_version) values (titular, revision);
  if identity_private.subject() is distinct from titular or
     revision is distinct from (identity_private.terms()->>'version') then
    raise exception 'Acesso indisponível.';
  end if;
  return case when first_completion then 'created' else 'accepted' end;
end
$$;

revoke execute on all functions in schema identity_private from public, anon, authenticated, service_role;
grant execute on function identity_private.situation(), identity_private.profile(),
  identity_private.complete(text, boolean, text) to authenticated;
reset role;
revoke create on schema identity_private from identity_executor;

create policy own_acceptances on identity_private.terms_acceptances
  for select to identity_executor using (user_id = identity_private.subject());
create policy accept_current on identity_private.terms_acceptances
  for insert to identity_executor with check (
    user_id = identity_private.subject() and terms_version = identity_private.terms()->>'version'
  );
create policy complete_own on identity_private.profiles
  for insert to identity_executor with check (user_id = identity_private.subject());
create policy eligible_profile on identity_private.profiles
  for select to identity_executor using (
    user_id = identity_private.subject() and exists (
      select from identity_private.terms_acceptances a
      where a.user_id = profiles.user_id and a.terms_version = identity_private.terms()->>'version'
    )
  );

create function public.identity_situation() returns jsonb
language sql security invoker set search_path = '' as $$ select identity_private.situation() $$;
create function public.identity_profile() returns text
language sql security invoker set search_path = '' as $$ select identity_private.profile() $$;
create function public.identity_complete(p_version text, p_accepted boolean, p_name text default null)
returns text language sql security invoker set search_path = '' as $$
  select identity_private.complete(p_version, p_accepted, p_name)
$$;
revoke all on function public.identity_situation(), public.identity_profile(),
  public.identity_complete(text, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.identity_situation(), public.identity_profile(),
  public.identity_complete(text, boolean, text) to authenticated;
commit;
