// Login session storage for supabase-js. The session lives in the phone's keychain/keystore, split into pieces because
// some iOS versions refuse values over ~2 KB. Plain storage only holds a marker saying where the pieces are.
type Plain = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Vault = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
};

const PIECE = 2000;
const MARKER = /^secure:([01]):(\d+)$/; // which of the two slots is live, and how many pieces it has

export function secureSession(plain: Plain, vault: Vault) {
  const names = (key: string, marker: string | null) => {
    const m = marker?.match(MARKER);
    return m ? Array.from({ length: Number(m[2]) }, (_, i) => `${key}.${m[1]}.${i}`) : [];
  };

  // Writes to the unused slot, then flips the marker, so a crash or failure mid-write leaves the old session intact.
  async function write(key: string, value: string) {
    const old = plain.getItem(key);
    const pieces = encodeURIComponent(value).match(new RegExp(`.{1,${PIECE}}`, 'g')) ?? [];
    const marker = `secure:${old?.startsWith('secure:0') ? 1 : 0}:${pieces.length}`;
    const next = names(key, marker);
    for (let i = 0; i < pieces.length; i++) await vault.set(next[i], pieces[i]);
    plain.setItem(key, marker);
    for (const n of names(key, old)) await vault.del(n).catch(() => {});
  }

  async function read(key: string) {
    const raw = plain.getItem(key);
    if (raw === null) return null; // also a reinstall: iOS keeps keychain items, but they are not this install's
    if (!MARKER.test(raw)) {
      // Session saved by an older app version: move it, and keep using it as is if that fails.
      await write(key, raw).catch((e) => console.warn('Could not move session', e));
      return raw;
    }
    // A vault error must throw: returning null would look like "signed out" and create a new guest account.
    let value = '';
    for (const n of names(key, raw)) {
      const piece = await vault.get(n);
      if (piece === null) return null;
      value += piece;
    }
    return decodeURIComponent(value);
  }

  async function remove(key: string) {
    const old = plain.getItem(key);
    plain.removeItem(key);
    for (const n of names(key, old)) await vault.del(n).catch(() => {});
  }

  // One operation at a time, so a read never lands between a slot being replaced and deleted.
  let tail: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run;
    return run;
  };
  return {
    getItem: (key: string) => inOrder(() => read(key)),
    setItem: (key: string, value: string) => inOrder(() => write(key, value)),
    removeItem: (key: string) => inOrder(() => remove(key)),
  };
}
