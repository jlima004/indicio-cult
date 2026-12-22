begin;
-- D81. Only this zero-argument reader crosses into Auth. Unknown refresh
-- representations (including counter-based sessions) fail closed.
create function identity_private.password_session()
returns table (
  user_id uuid, session_id uuid, started_at timestamptz, expires_at timestamptz
)
language sql volatile security definer set search_path = '' as $$
  with context as (
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb as claims,
           clock_timestamp() as checked
  )
  select u.id, s.id, s.created_at, s.not_after
  from context c
  join auth.sessions s on s.id = (c.claims->>'session_id')::uuid
  join auth.users u on u.id = s.user_id and u.id = (c.claims->>'sub')::uuid
  where c.claims->>'role' = 'authenticated' and u.role = 'authenticated'
    and c.claims->'is_anonymous' = 'false'::jsonb and u.is_anonymous is false
    and jsonb_typeof(c.claims->'exp') = 'number'
    and (c.claims->>'exp')::bigint > extract(epoch from c.checked)
    and s.created_at <= c.checked and s.created_at > c.checked - interval '720 hours'
    and (s.not_after is null or s.not_after > c.checked)
    and s.oauth_client_id is null and s.refresh_token_counter is null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= c.checked)
    and u.email_confirmed_at <= c.checked and u.email <> '' and u.email_change = ''
    and c.claims->>'email' = u.email
    and (select count(*) = 1 and bool_and(i.provider = 'email'
          and i.provider_id = u.id::text and i.email = u.email
          and i.identity_data->>'sub' = u.id::text
          and i.identity_data->'email_verified' = 'true'::jsonb)
         from auth.identities i where i.user_id = u.id)
    and case when jsonb_typeof(c.claims->'amr') = 'array'
             then jsonb_array_length(c.claims->'amr') = 1 else false end
    and c.claims#>>'{amr,0,method}' = 'password'
    and (select count(*) = 1 and bool_and(m.authentication_method = 'password')
         from auth.mfa_amr_claims m where m.session_id = s.id)
    and exists (select from auth.refresh_tokens r
                where r.session_id = s.id and r.user_id = u.id::text and r.revoked is false)
$$;
revoke all on function identity_private.password_session() from public, anon, authenticated, service_role;
grant execute on function identity_private.password_session() to identity_executor;
grant create on schema identity_private to identity_executor;
set local role identity_executor;
create or replace function identity_private.session_evidence()
returns table (
  user_id uuid, session_id uuid, started_at timestamptz, expires_at timestamptz,
  active boolean, unblocked boolean, method text, mailbox_proven boolean,
  sole_email_identity boolean
)
language sql volatile set search_path = '' as $$
  select p.user_id, p.session_id, p.started_at, p.expires_at,
         true, true, 'password'::text, true, true
  from identity_private.password_session() p
$$;
-- C01 needs to match the verified request and keep the earlier deadline
-- across owner(). C02 situation alone has neither session ID nor timestamps.
create function identity_private.customer_session() returns jsonb
language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object(
    'subject', e.user_id, 'sessionId', e.session_id,
    'createdAtMs', floor(extract(epoch from e.started_at) * 1000),
    'expiresAtMs', floor(extract(epoch from least(
      e.started_at + interval '720 hours', e.expires_at,
      to_timestamp((current_setting('request.jwt.claims')::jsonb->>'exp')::bigint)
    )) * 1000)
  )
  from identity_private.session_evidence() e
  where exists (
    select from identity_private.terms_acceptances a
    where a.user_id = e.user_id and a.terms_version = identity_private.terms()->>'version'
  )
$$;
revoke all on function identity_private.customer_session() from public, anon, authenticated, service_role;
grant execute on function identity_private.customer_session() to authenticated;
reset role;
revoke create on schema identity_private from identity_executor;

create function public.identity_session() returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select identity_private.customer_session()
$$;
revoke all on function public.identity_session() from public, anon, authenticated, service_role;
grant execute on function public.identity_session() to authenticated;

do $$
begin
  if (select proowner from pg_proc where oid = 'identity_private.password_session()'::regprocedure)
       <> 'postgres'::regrole
     or exists (
       select from pg_roles where rolname in ('anon','authenticated','service_role')
         and has_function_privilege(oid, 'identity_private.password_session()', 'execute')
     )
     or has_schema_privilege('identity_executor', 'auth', 'usage')
     or has_schema_privilege('identity_executor', 'identity_private', 'create')
  then raise exception 'Unexpected identity privileges'; end if;
end
$$;
commit;
