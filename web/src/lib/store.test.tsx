import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListDetail, ListSummary, Me, Task } from '@tally/shared';
import { fakeServer, settle, signIn, signOut, type FakeServer } from '../test/harness';
import { DataProvider, useData } from './store';

/* The provider asks Firebase who is signed in and holds a live stream open.
   Neither survives a test run, and neither is what is under test here: what is
   under test is the cache wiring between them. */
vi.mock('./auth', async () => {
  const { useFakeAuth } = await import('../test/harness');
  return { useAuth: useFakeAuth };
});
vi.mock('./stream', () => ({ connectStream: () => () => undefined }));

const alex: Me = { id: 'alex', displayName: 'Alex', email: 'alex@example.com', photoUrl: null };
const sam: Me = { id: 'sam', displayName: 'Sam', email: null, photoUrl: null };

const ALEX_UID = 'firebase-alex';
const SAM_UID = 'firebase-sam';

function list(id: string, name: string): ListSummary {
  return {
    id,
    name,
    emoji: '🏠',
    color: 'blurple',
    ownerId: 'alex',
    spaceId: 'home-space',
    private: false,
    createdAt: '2026-08-01T00:00:00.000Z',
    cadence: 'daily',
    cadenceIntervalDays: 3,
    weekStart: 1,
    timezone: 'Europe/London',
    resetHour: 4,
    role: 'owner',
    taskCount: 0,
    doneCount: 0,
    periodKey: 'd:2026-08-13',
    // Far enough ahead that nothing restored has expired out from under a test.
    resetsAt: '2099-01-01T00:00:00.000Z',
    members: [],
  };
}

/** An hour ago, so a copy can be told apart from a fresh fetch by its timestamp. */
const SAVED_AT = Date.parse('2026-08-13T07:00:00.000Z');

/** What a previous session would have left on the device. */
function seedCache(uid: string, me: Me, lists: ListSummary[]): void {
  const details: Record<string, ListDetail> = {};
  window.localStorage.setItem(
    'tally.cache',
    JSON.stringify({ version: 2, uid, me, savedAt: SAVED_AT, spaces: [], lists, details }),
  );
}

function storedCache(): { uid: string; savedAt: number; lists: ListSummary[] } | null {
  const raw = window.localStorage.getItem('tally.cache');
  return raw ? (JSON.parse(raw) as { uid: string; savedAt: number; lists: ListSummary[] }) : null;
}

/** Renders the bits of the store's contract these tests make claims about. */
function Probe() {
  const { lists, listsLoading, savedAt } = useData();
  return (
    <div>
      <p data-testid="status">{listsLoading ? 'loading' : 'ready'}</p>
      <p data-testid="saved">{savedAt === null ? 'never' : String(savedAt)}</p>
      <ul data-testid="lists">
        {lists.map((item) => (
          <li key={item.id}>{item.name}</li>
        ))}
      </ul>
    </div>
  );
}

const names = () => [...screen.getByTestId('lists').children].map((item) => item.textContent);

const mount = () =>
  render(
    <DataProvider>
      <Probe />
    </DataProvider>,
  );

let server: FakeServer;

beforeEach(() => {
  window.localStorage.clear();
  server = fakeServer();
});

afterEach(() => {
  server.restore();
  signOut();
});

describe('DataProvider and the saved copy', () => {
  it('puts the saved lists on screen before the request for them comes back', async () => {
    // The lift-and-basement case: something to look at while /api/lists hangs.
    seedCache(ALEX_UID, alex, [list('home', 'Home'), list('flat', 'Flat admin')]);
    server.hold('/lists');
    signIn(ALEX_UID, alex);

    mount();

    expect(names()).toEqual(['Home', 'Flat admin']);
    expect(screen.getByTestId('status').textContent).toBe('ready');
    // ...and it did not settle for the copy: the request went out anyway.
    await waitFor(() => expect(server.asked).toContain('/api/lists'));
  });

  it('replaces the saved copy with what the server says when it lands', async () => {
    seedCache(ALEX_UID, alex, [list('home', 'Home')]);
    const respond = server.hold('/lists');
    signIn(ALEX_UID, alex);

    mount();
    expect(names()).toEqual(['Home']);

    respond([list('home', 'Home'), list('bins', 'Bins')]);

    await waitFor(() => expect(names()).toEqual(['Home', 'Bins']));
  });

  it('shows nothing rather than a stranger’s lists when the copy is someone else’s', async () => {
    // A shared tablet. Sam signs in; Alex's saved copy must not be offered up.
    seedCache(ALEX_UID, alex, [list('home', 'Home')]);
    server.hold('/lists');
    signIn(SAM_UID, sam);

    mount();

    expect(names()).toEqual([]);
    await waitFor(() => expect(server.asked).toContain('/api/lists'));
  });

  it('saves what the server sent, so the next launch has it', async () => {
    server.answer('/lists', [list('home', 'Home')]);
    signIn(ALEX_UID, alex);

    mount();

    await waitFor(() => expect(storedCache()?.lists.map((item) => item.name)).toEqual(['Home']));
    expect(storedCache()?.uid).toBe(ALEX_UID);
  });

  it('keeps the copy, and the moment it was true, when the request never lands', async () => {
    // Offline for the whole session. The failure must not empty the screen, and
    // the age shown has to stay the age of the data — not the age of the attempt.
    seedCache(ALEX_UID, alex, [list('home', 'Home')]);
    signIn(ALEX_UID, alex);

    mount();
    await settle();

    expect(names()).toEqual(['Home']);
    expect(screen.getByTestId('saved').textContent).toBe(String(SAVED_AT));
    expect(storedCache()?.savedAt).toBe(SAVED_AT);
  });
});

describe('DataProvider on sign-out', () => {
  it('leaves nothing on the screen or on the device', async () => {
    server.answer('/lists', [list('home', 'Home')]);
    signIn(ALEX_UID, alex);

    mount();
    await waitFor(() => expect(names()).toEqual(['Home']));
    expect(storedCache()).not.toBeNull();

    signOut();

    expect(names()).toEqual([]);
    expect(window.localStorage.getItem('tally.cache')).toBeNull();
    expect(screen.getByTestId('saved').textContent).toBe('never');
  });

  it('does not hand one account’s lists to the next account to sign in', async () => {
    // The wipe and the save are scheduled in the same commit, so a save guarded
    // on the signed-in uid alone would write Alex's lists under Sam's key.
    server.answer('/lists', [list('home', 'Home')]);
    signIn(ALEX_UID, alex);

    mount();
    await waitFor(() => expect(storedCache()?.uid).toBe(ALEX_UID));

    // Sam's own load never lands, so whatever is on screen or on disk after the
    // switch could only have come from Alex's session.
    server.hold('/lists');
    signIn(SAM_UID, sam);

    expect(names()).toEqual([]);
    expect(storedCache()).toBeNull();
    await settle();
    expect(storedCache()).toBeNull();
  });
});

/* ---------- moving a task ---------- */

function task(id: string, position: number): Task {
  return { id, listId: 'home', title: id, notes: null, position, completion: null };
}

function detail(tasks: Task[]): ListDetail {
  return { ...list('home', 'Home'), taskCount: tasks.length, tasks, members: [] };
}

const morning = () => detail([task('cat', 1), task('plants', 2), task('bins', 3)]);

/** Exposes the store itself, so a test can call `moveTask` the way a drop does. */
let store: ReturnType<typeof useData>;

function MoveProbe() {
  store = useData();
  const tasks = store.getList('home')?.tasks ?? [];
  return (
    <div>
      <p data-testid="order">{tasks.map((item) => item.title).join(',')}</p>
      <p data-testid="error">{store.error ?? ''}</p>
      <p data-testid="pending">{store.pending}</p>
    </div>
  );
}

const order = () => screen.getByTestId('order').textContent;
const shownError = () => screen.getByTestId('error').textContent;

/** Signed in, with the morning list loaded the way opening it would. */
async function mountWithList() {
  server.answer('/lists', [list('home', 'Home')]);
  server.answer('/lists/home', morning());
  signIn(ALEX_UID, alex);
  render(
    <DataProvider>
      <MoveProbe />
    </DataProvider>,
  );
  await act(async () => {
    await store.loadList('home');
  });
  expect(order()).toBe('cat,plants,bins');
}

const move = (taskId: string, toIndex: number) =>
  act(() => store.moveTask('home', taskId, toIndex));

const STALE = 'Someone else changed the order — this is the list as it is now';

describe('DataProvider moving a task', () => {
  it('applies the list the server sends back wholesale, not just the local order', async () => {
    await mountWithList();
    // The server's answer differs from anything this device could have worked
    // out for itself — renumbered, and with a task someone else added — so
    // only a store that takes it as given ends up showing it.
    const respond = server.hold('/tasks/bins/move');
    move('bins', 0);
    expect(order()).toBe('bins,cat,plants');

    respond(detail([task('bins', 1000), task('cat', 2000), task('plants', 3000), task('post', 4000)]));

    await waitFor(() => expect(order()).toBe('bins,cat,plants,post'));
    expect(store.getList('home')?.tasks.map((item) => item.position)).toEqual([1000, 2000, 3000, 4000]);
  });

  it('puts the order back on a refusal, fetches the real one, and keeps saying why', async () => {
    await mountWithList();
    // The shipped route answers a stale view with 400; 409 is covered below.
    server.refuse('/tasks/cat/move', 400, 'anchors_not_adjacent');
    const refetched = server.hold('/lists/home');

    move('cat', 2);

    // Restored before the refetch lands: what was on screen was a fiction.
    await waitFor(() => expect(order()).toBe('cat,plants,bins'));
    expect(server.asked.filter((url) => url === '/api/lists/home')).toHaveLength(2);

    // The real order is somebody else's — and a successful load clears the
    // error line, so the message must be set after it rather than before.
    refetched(detail([task('plants', 1), task('cat', 2), task('bins', 3)]));
    await waitFor(() => expect(order()).toBe('plants,cat,bins'));
    await settle();
    expect(shownError()).toBe(STALE);
  });

  it('reads a 409 the same way', async () => {
    await mountWithList();
    server.refuse('/tasks/cat/move', 409, 'stale_order');

    move('cat', 2);

    await waitFor(() => expect(shownError()).toBe(STALE));
    expect(order()).toBe('cat,plants,bins');
  });

  it('shows the server’s own words when the move is forbidden', async () => {
    // A role change mid-session: the server's explanation is the useful one.
    await mountWithList();
    server.refuse('/tasks/cat/move', 403, 'Viewers can’t reorder this list');

    move('cat', 2);

    await waitFor(() => expect(shownError()).toBe('Viewers can’t reorder this list'));
    expect(order()).toBe('cat,plants,bins');
  });

  it('puts the order back when offline and queues nothing to replay later', async () => {
    // No route registered for the move: the request never leaves the device.
    await mountWithList();

    move('cat', 2);
    expect(order()).toBe('plants,bins,cat');

    await waitFor(() => expect(order()).toBe('cat,plants,bins'));
    expect(shownError()).toBe('Could not move that — you appear to be offline');
    expect(screen.getByTestId('pending').textContent).toBe('0');
    expect(window.localStorage.getItem('tally.outbox') ?? '[]').not.toContain('cat');
  });
});
