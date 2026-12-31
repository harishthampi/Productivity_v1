import 'expo-sqlite/localStorage/install';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { PermanentError, type Mutation } from '../core/queue';
import { secureSession } from '../core/secureSession';
import type { AttemptLog, ServerData, Task } from '../core/tasks';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// Readable after the first unlock, so answering a check-in from the lock screen can still sync.
const keychain = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const sessionStorage =
  Platform.OS === 'web'
    ? globalThis.localStorage // no secure storage in browsers; the web build only serves the RSVP page
    : secureSession(globalThis.localStorage, {
        get: (k) => SecureStore.getItemAsync(k, keychain),
        set: (k, v) => SecureStore.setItemAsync(k, v, keychain),
        del: (k) => SecureStore.deleteItemAsync(k, keychain),
      });

// No env → local-only mode: mutations stay queued until a backend is configured.
export const supabase =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          storage: sessionStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          flowType: 'pkce', // OAuth returns a ?code= to the app, exchanged in lib/auth.ts
        },
      })
    : null;

export async function ensureSession() {
  if (!supabase) throw new Error('Backend not configured');
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  // Guests get an anonymous account; signing in later links a real identity to it (lib/auth.ts).
  const { error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
}

// Postgres classes 22 (bad data), 23 (constraint) and 42 (RLS/permission) never succeed on retry.
const isPermanent = (code?: string) => !!code && /^(22|23|42)/.test(code);

export async function send(m: Mutation) {
  await ensureSession();
  const db = supabase!;
  const { error } =
    m.op === 'upsert_task'
      ? await db.from('tasks').upsert(m.payload)
      : m.op === 'insert_log'
        ? await db
            .from('task_attempt_logs')
            .upsert(m.payload, { onConflict: 'idempotency_key', ignoreDuplicates: true })
        : await db
            .from('tasks')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', m.payload.id);
  if (error) throw isPermanent(error.code) ? new PermanentError(error.message) : error;
}

// ─── Download ───
type Row = Record<string, unknown>;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const toTask = ({ user_id: _u, deleted_at: _d, ...t }: Row) =>
  ({
    ...t,
    scheduled_at: iso(t.scheduled_at),
    checkin_due_at: iso(t.checkin_due_at),
    completed_at: iso(t.completed_at),
    created_at: iso(t.created_at),
    updated_at: iso(t.updated_at),
  }) as Task;
const toLog = ({ user_id: _u, ...l }: Row) =>
  ({
    ...l,
    scheduled_at: iso(l.scheduled_at),
    checkin_prompted_at: iso(l.checkin_prompted_at),
    resolved_at: iso(l.resolved_at),
    retry_target_at: iso(l.retry_target_at),
  }) as AttemptLog;

const PAGE = 1000; // Supabase returns at most 1000 rows per request by default
async function allRows(table: 'tasks' | 'task_attempt_logs') {
  const out: Row[] = [];
  for (;;) {
    const { data, error } = await supabase!
      .from(table)
      .select('*')
      .order('id')
      .range(out.length, out.length + PAGE - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < PAGE) return out;
  }
}

/** Everything the signed-in account has, or null when nobody is signed in. */
// shortcut: downloads the full history each time; add a server-side "changed since" cursor if histories get large.
export async function pull(): Promise<ServerData | null> {
  const { data } = await supabase!.auth.getSession();
  if (!data.session) return null;
  const [tasks, logs] = await Promise.all([allRows('tasks'), allRows('task_attempt_logs')]);
  return {
    tasks: tasks.filter((t) => !t.deleted_at).map(toTask),
    logs: logs.map(toLog),
    deletedIds: tasks.filter((t) => t.deleted_at).map((t) => t.id as string),
  };
}
