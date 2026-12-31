// Two-way task sync rules (newest edit wins, deletes are final) and invite link expiry.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = new URL('../migrations/', import.meta.url);
const ME = '00000000-0000-0000-0000-00000000000a';
const GUEST = '00000000-0000-0000-0000-00000000000b';
let db;

const as = (uid, sql, params) =>
  db.transaction(async (tx) => {
    await tx.query(`set local role ${uid ? 'authenticated' : 'anon'}`);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    return (await tx.query(sql, params)).rows;
  });
// Same statement shape PostgREST builds for the app's upsert.
const push = (id, title, updatedAt) =>
  as(
    ME,
    `insert into tasks (id, title, scheduled_at, updated_at) values ($1, $2, '2026-01-01T10:00Z', $3)
     on conflict (id) do update set title = excluded.title, updated_at = excluded.updated_at`,
    [id, title, updatedAt],
  );
const get = async (id) => (await as(ME, `select * from tasks where id = $1`, [id]))[0];

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
  `);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
  }
  await db.exec(`grant all on all tables in schema public to anon, authenticated;`);
  await db.query(`insert into auth.users (id) values ($1), ($2)`, [ME, GUEST]);
});

test('newest edit wins whatever order the phones sync in; replays are harmless', async () => {
  const id = '10000000-0000-0000-0000-000000000001';
  await push(id, 'first', '2026-01-01T10:00Z');
  await push(id, 'newer', '2026-01-01T12:00Z');
  await push(id, 'older, synced late', '2026-01-01T11:00Z');
  assert.equal((await get(id)).title, 'newer');
  await push(id, 'newer', '2026-01-01T12:00Z');
  assert.equal((await get(id)).title, 'newer');
});

test('a phone with a fast clock cannot lock out later edits', async () => {
  const id = '10000000-0000-0000-0000-000000000002';
  await push(id, 'from the future', '2099-01-01T00:00Z');
  assert.ok((await get(id)).updated_at <= new Date());
  await push(id, 'real edit', new Date(Date.now() + 1000).toISOString());
  assert.equal((await get(id)).title, 'real edit');
});

test('delete is final, erases the content and removes the logs', async () => {
  const id = '10000000-0000-0000-0000-000000000003';
  await push(id, 'private title', '2026-01-01T10:00Z');
  await as(ME, `update tasks set notes = 'private note' where id = $1`, [id]);
  await as(
    ME,
    `insert into task_attempt_logs (task_id, attempt_number, scheduled_at, outcome, idempotency_key)
     values ($1, 1, now(), 'completed_on_time', gen_random_uuid())`,
    [id],
  );
  await as(ME, `update tasks set deleted_at = now() where id = $1`, [id]);
  await push(id, 'offline edit from another phone', new Date().toISOString());
  const t = await get(id);
  assert.ok(t.deleted_at);
  assert.equal(t.title, 'Deleted task');
  assert.equal(t.notes, null);
  assert.equal((await as(ME, `select 1 from task_attempt_logs where task_id = $1`, [id])).length, 0);
});

test('invite links stop working 24 h after the start, and reopen if the event moves', async () => {
  const invite = async (hoursAgo) => {
    const [e] = await as(
      ME,
      `insert into events (title, scheduled_at, event_timezone) values ('E', now() - make_interval(hours => $1), 'UTC') returning id`,
      [hoursAgo],
    );
    const [i] = await as(
      ME,
      `insert into event_invites (event_id, invitee_display_name) values ($1, 'G') returning invite_token t`,
      [e.id],
    );
    return { id: e.id, token: i.t };
  };
  const recent = await invite(23);
  assert.equal((await as(null, `select * from get_invite_by_token($1)`, [recent.token])).length, 1);
  await as(null, `select respond_to_invite($1, 'accepted')`, [recent.token]);

  const old = await invite(25);
  assert.equal((await as(null, `select * from get_invite_by_token($1)`, [old.token])).length, 0);
  await assert.rejects(as(null, `select respond_to_invite($1, 'accepted')`, [old.token]), /not found/);
  await assert.rejects(as(GUEST, `select claim_invite($1)`, [old.token]), /not found/);

  await as(ME, `update events set scheduled_at = now() + interval '1 day' where id = $1`, [old.id]);
  assert.equal((await as(GUEST, `select claim_invite($1) e`, [old.token]))[0].e, old.id);
});
