import { describe, expect, it } from 'vitest';
import { readCollapsed, storeCollapsed, toggleCollapsed } from './collapsed';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

/** Storage that refuses everything, like Safari in private browsing used to. */
const broken = {
  getItem(): string | null {
    throw new Error('SecurityError');
  },
  setItem(): void {
    throw new Error('QuotaExceededError');
  },
};

describe('readCollapsed', () => {
  it('starts with everything expanded when nothing is stored', () => {
    expect(readCollapsed(new MemoryStorage()).size).toBe(0);
  });

  it('reads back what was stored', () => {
    const storage = new MemoryStorage();
    storeCollapsed(storage, new Set(['home', 'flat']));

    expect([...readCollapsed(storage)].sort()).toEqual(['flat', 'home']);
  });

  it('keeps the key under the app prefix, next to the theme', () => {
    const storage = new MemoryStorage();
    storeCollapsed(storage, new Set(['home']));

    expect([...storage.data.keys()]).toEqual(['tally.collapsedSpaces']);
  });

  it.each([
    ['not JSON', '{nope'],
    ['an object', '{"home":true}'],
    ['a bare string', '"home"'],
    ['null', 'null'],
    ['an array with something other than ids in it', '["home", 3]'],
  ])('treats %s as nothing collapsed', (_, stored) => {
    const storage = new MemoryStorage();
    storage.setItem('tally.collapsedSpaces', stored);

    expect(readCollapsed(storage).size).toBe(0);
  });

  it('treats unreadable storage as nothing collapsed', () => {
    expect(readCollapsed(broken).size).toBe(0);
  });
});

describe('storeCollapsed', () => {
  it('does not throw when storage refuses the write', () => {
    expect(() => storeCollapsed(broken, new Set(['home']))).not.toThrow();
  });

  it('round-trips an empty set', () => {
    const storage = new MemoryStorage();
    storeCollapsed(storage, new Set(['home']));
    storeCollapsed(storage, new Set());

    expect(readCollapsed(storage).size).toBe(0);
  });
});

describe('toggleCollapsed', () => {
  it('adds a space that was expanded and removes one that was collapsed', () => {
    const once = toggleCollapsed(new Set(), 'home');
    expect([...once]).toEqual(['home']);

    expect(toggleCollapsed(once, 'home').size).toBe(0);
  });

  it('leaves the set it was given alone, so React sees a new one', () => {
    const before = new Set(['home']);
    const after = toggleCollapsed(before, 'flat');

    expect(after).not.toBe(before);
    expect([...before]).toEqual(['home']);
  });
});
