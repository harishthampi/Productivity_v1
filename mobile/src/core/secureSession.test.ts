import { test } from 'node:test';
import assert from 'node:assert/strict';
import { secureSession } from './secureSession.ts';

const KEY = 'sb-abc-auth-token';
function setup(initial: Record<string, string> = {}) {
  const plain = new Map(Object.entries(initial));
  const vault = new Map<string, string>();
  const fail = { set: false, get: false };
  const storage = secureSession(
    {
      getItem: (k) => plain.get(k) ?? null,
      setItem: (k, v) => void plain.set(k, v),
      removeItem: (k) => void plain.delete(k),
    },
    {
      get: async (k) => {
        if (fail.get) throw new Error('keychain locked');
        return vault.get(k) ?? null;
      },
      set: async (k, v) => {
        if (fail.set) throw new Error('keychain full');
        assert.ok(Buffer.byteLength(v) <= 2048);
        vault.set(k, v);
      },
      del: async (k) => void vault.delete(k),
    },
  );
  return { plain, vault, fail, storage };
}
const big = (c: string) => JSON.stringify({ access_token: c.repeat(5000), name: 'Zoë 🏸' });

test('long sessions round-trip in small pieces and never touch plain storage', async () => {
  const { plain, vault, storage } = setup();
  await storage.setItem(KEY, big('a'));
  assert.equal(await storage.getItem(KEY), big('a'));
  assert.ok(![...plain.values()].join().includes('aaaa'));
  await storage.setItem(KEY, 'short');
  assert.equal(await storage.getItem(KEY), 'short');
  assert.equal(vault.size, 1); // old pieces cleaned up
  await storage.removeItem(KEY);
  assert.equal(await storage.getItem(KEY), null);
  assert.equal(vault.size, 0);
});

test('an existing plain session is moved, not lost', async () => {
  const { plain, storage } = setup({ [KEY]: big('b') });
  assert.equal(await storage.getItem(KEY), big('b'));
  assert.ok(!plain.get(KEY)!.includes('bbbb'));
  assert.equal(await storage.getItem(KEY), big('b'));
});

test('if secure storage fails, the old session survives', async () => {
  const moved = setup({ [KEY]: big('c') });
  moved.fail.set = true;
  assert.equal(await moved.storage.getItem(KEY), big('c'));
  assert.equal(moved.plain.get(KEY), big('c'));

  const saved = setup();
  await saved.storage.setItem(KEY, big('d'));
  saved.fail.set = true;
  await assert.rejects(saved.storage.setItem(KEY, big('e')));
  assert.equal(await saved.storage.getItem(KEY), big('d'));
  saved.fail.get = true; // must not look like "signed out"
  await assert.rejects(saved.storage.getItem(KEY), /locked/);
});

test('a read during a write never sees a missing session', async () => {
  const { storage } = setup();
  await storage.setItem(KEY, big('f'));
  const [, seen] = await Promise.all([storage.setItem(KEY, big('g')), storage.getItem(KEY)]);
  assert.equal(seen, big('g'));
});

test('a reinstalled app ignores pieces iOS kept in the keychain', async () => {
  const { plain, storage } = setup();
  await storage.setItem(KEY, 'old owner');
  plain.clear();
  assert.equal(await storage.getItem(KEY), null);
});
