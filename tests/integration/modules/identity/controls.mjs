import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { post, api, key } from './stack.mjs'

export async function surface(db, s) {
  const check = async (sql) => assert((await db.query(sql)).rows[0].ok === true)
  await check(`select count(*)=3 and bool_and(
 not has_function_privilege(oid,'identity_private.password_session()','execute')
 and not has_function_privilege(oid,'identity_private.session_evidence()','execute')
 and not has_schema_privilege(oid,'identity_private','create')
 and not has_any_column_privilege(oid,'identity_private.profiles','select,insert,update')
 and not has_any_column_privilege(oid,'identity_private.terms_acceptances','select,insert,update')
 and has_function_privilege(oid,'public.identity_session()','execute')=(rolname='authenticated')
 ) ok from pg_roles where rolname in ('anon','authenticated','service_role')`)
  await check(`select not (rolcanlogin or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolsuper or rolreplication
 or has_schema_privilege(oid,'identity_private','create') or has_schema_privilege(oid,'auth','usage')
 or exists(select from pg_auth_members where member=pg_roles.oid))
 and has_function_privilege(oid,'identity_private.password_session()','execute') ok
 from pg_roles where rolname='identity_executor'`)
  await check(`select count(*)=2 and bool_and(relrowsecurity and relowner<>'identity_executor'::regrole)
 and not exists(select from pg_publication_tables where schemaname='identity_private')
 and not exists(select from pg_views where schemaname in ('public','graphql_public') and definition like '%identity_private%')
 ok from pg_class where relnamespace='identity_private'::regnamespace and relkind in ('r','v','m')`)
  await check(
    `select count(*)=4 and bool_and(not prosecdef) ok from pg_proc where pronamespace='public'::regnamespace and proname like 'identity_%'`,
  )
  await check(
    `select count(*)=1 and bool_and(proname='password_session' and pronargs=0 and proconfig=array['search_path=""']) ok from pg_proc where pronamespace='identity_private'::regnamespace and prosecdef and proowner='postgres'::regrole`,
  )
  for (const schema of ['public', 'identity_private'])
    for (const path of [
      'profiles',
      'terms_acceptances',
      'rpc/password_session',
      'rpc/session_evidence',
    ]) {
      const r = await fetch(api + '/rest/v1/' + path, {
        headers: {
          apikey: key,
          Authorization: 'Bearer ' + s.access_token,
          'Accept-Profile': schema,
        },
        redirect: 'error',
      })
      assert([404, 406].includes(r.status))
    }
  const gql = await post(
    '/graphql/v1',
    { query: '{ __schema { types { name } } }' },
    s.access_token,
  )
  if (gql.data)
    assert(
      !gql.data.__schema.types.some((t) =>
        /profiles|termsacceptances|passwordsession/i.test(t.name),
      ),
    )
  else assert(gql.errors?.[0].message === 'pg_graphql extension is not enabled.')
  console.log('T10 grants RLS API GraphQL', gql.data ? 'filtered' : 'disabled')
}

export async function simulate(db, claims) {
  const c = await db.connect()
  try {
    await c.query('begin')
    await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(claims)])
    await c.query(
      "update auth.sessions set created_at=now()-interval '719 hours',not_after=now()+interval '10 minutes' where id=$1",
      [claims.session_id],
    )
    await c.query('set local role authenticated')
    const valid = await c.query(
      "select public.identity_profile() as name, public.identity_session() as session, floor(extract(epoch from now()+interval '10 minutes')*1000)::text as deadline",
    )
    assert(
      valid.rows[0].name === 'A' &&
        valid.rows[0].session.expiresAtMs === Number(valid.rows[0].deadline),
    )
    await c.query('rollback')
    // Simulate an outdated acceptance without replacing the evidence reader.
    await c.query('begin')
    await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(claims)])
    await c.query(
      "update identity_private.terms_acceptances set terms_version='old' where user_id=$1",
      [claims.sub],
    )
    await c.query('set local role authenticated')
    const before = await c.query(
      'select public.identity_profile() as name, public.identity_session() as session, public.identity_situation() as situation',
    )
    assert(
      before.rows[0].name === null &&
        before.rows[0].session === null &&
        !before.rows[0].situation.eligible,
    )
    const accept = await c.query(
      "select public.identity_complete('teste-c02-v1',true,'changed') as result",
    )
    assert(accept.rows[0].result === 'accepted')
    assert((await c.query('select public.identity_profile() as name')).rows[0].name === 'A')
    await c.query('rollback')
    const audit = await db.query(
      'select terms_version from identity_private.terms_acceptances where user_id=$1',
      [claims.sub],
    )
    assert.deepEqual(audit.rows, [{ terms_version: 'teste-c02-v1' }])
    console.log('T02 reacceptance and rollback')
    for (const [change, patch = {}] of [
      ["update auth.users set banned_until=now()+interval '1 hour' where id=$1"],
      ['update auth.users set deleted_at=now() where id=$1'],
      ["update auth.users set email_change='pending-'||id||'@example.invalid' where id=$1"],
      ['update auth.users set email_confirmed_at=null where id=$1'],
      [
        "insert into auth.identities(provider_id,user_id,identity_data,provider) values(gen_random_uuid()::text,$1,'{}','google')",
      ],
      ['update auth.refresh_tokens set revoked=true where user_id=$1'],
      ["update auth.sessions set created_at=now()+interval '1 hour' where user_id=$1"],
      ["update auth.sessions set created_at=now()-interval '720 hours' where user_id=$1"],
      ['update auth.sessions set not_after=now() where user_id=$1'],
      [
        "update auth.mfa_amr_claims set authentication_method='otp' where session_id in(select id from auth.sessions where user_id=$1)",
      ],
      [null, { amr: null }],
      [null, { amr: [] }],
      [null, { amr: [{ method: 'password' }, { method: 'otp' }] }],
      [null, { amr: [{ method: 'unknown' }] }],
      [null, { session_id: null }],
      [null, { sub: crypto.randomUUID() }],
    ]) {
      await c.query('begin')
      if (change) assert((await c.query(change, [claims.sub])).rowCount > 0)
      await c.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ ...claims, ...patch }),
      ])
      await c.query('set local role authenticated')
      const result = await c.query(
        "select public.identity_profile(),public.identity_session(),public.identity_situation(),public.identity_complete('teste-c02-v1',true,'X')",
      )
      assert(Object.values(result.rows[0]).every((x) => x === null))
      await c.query('rollback')
    }
    console.log('T05 T09 simulated SQL denials')
  } finally {
    await c.query('rollback')
    c.release()
  }
}

export async function contention(db, sub, session, complete) {
  const c = await db.connect()
  let pending
  try {
    await c.query('begin')
    await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))', [sub])
    pending = complete(session)
    pending.catch(() => {})
    const end = Date.now() + 8000
    while (
      !(
        await db.query(
          'select exists(select from pg_stat_activity where $1=any(pg_blocking_pids(pid))) waiting',
          [c.processID],
        )
      ).rows[0].waiting
    ) {
      assert(Date.now() < end)
      await pause(40)
    }
    await post('/auth/v1/logout?scope=local', {}, session.access_token)
  } finally {
    await c.query('rollback')
    c.release()
  }
  assert((await pending) === null)
  const counts = await db.query(
    'select (select count(*) from identity_private.profiles where user_id=$1)+(select count(*) from identity_private.terms_acceptances where user_id=$1) n',
    [sub],
  )
  assert(counts.rows[0].n === '0')
  console.log('C blocked, revoked, zero writes')
}
