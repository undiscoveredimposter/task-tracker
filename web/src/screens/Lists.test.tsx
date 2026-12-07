import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListSummary, Me, SpaceSummary } from '@tally/shared';
import { Lists } from './Lists';

/**
 * Folding a space away on the lists home. The storage itself is covered in
 * collapsed.test.ts; what is only visible here is that the toggle hides the
 * cards without navigating, that the space name still goes to the space, and
 * that the fold is read back on the next mount.
 */

const alex: Me = { id: 'alex', displayName: 'Alex', email: 'alex@example.com', photoUrl: null };

const space = (id: string, name: string, emoji: string): SpaceSummary => ({
  id,
  name,
  emoji,
  ownerId: 'alex',
  createdAt: '2026-01-01T00:00:00Z',
  role: 'owner',
  members: [{ ...alex, role: 'owner', joinedAt: '2026-01-01T00:00:00Z' }],
  listCount: 0,
});

const list = (id: string, name: string, spaceId: string): ListSummary => ({
  id,
  name,
  emoji: '📋',
  color: '#5b6cff',
  ownerId: 'alex',
  spaceId,
  private: false,
  createdAt: '2026-01-01T00:00:00Z',
  cadence: 'daily',
  cadenceIntervalDays: 1,
  weekStart: 1,
  timezone: 'Europe/London',
  resetHour: 4,
  role: 'owner',
  taskCount: 5,
  doneCount: 3,
  periodKey: '2026-12-07',
  resetsAt: null,
  members: [alex],
});

let data: {
  spaces: SpaceSummary[];
  lists: ListSummary[];
  listsLoading: boolean;
  online: boolean;
  pending: number;
  savedAt: number | null;
};

vi.mock('../lib/auth', () => ({ useAuth: () => ({ me: alex }) }));
vi.mock('../lib/store', () => ({ useData: () => data }));

beforeEach(() => {
  window.localStorage.clear();
  data = {
    spaces: [space('home', 'Home', '🏠'), space('flat', 'Flat', '🏢')],
    lists: [
      list('cat', 'Feed the cat', 'home'),
      list('plants', 'Plants', 'home'),
      list('bins', 'Bins', 'flat'),
    ],
    listsLoading: false,
    online: true,
    pending: 0,
    savedAt: null,
  };
});

const mount = () =>
  render(
    <MemoryRouter>
      <Lists />
    </MemoryRouter>,
  );

describe('collapsing a space on the lists home', () => {
  it('starts with every space open', () => {
    mount();

    expect(screen.getByRole('button', { name: 'Collapse Home' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(screen.getByText('Feed the cat')).toBeTruthy();
    expect(screen.getByText('Bins')).toBeTruthy();
  });

  it('hides that space’s lists, and only that space’s, and says how many there are', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Home' }));

    expect(screen.queryByText('Feed the cat')).toBeNull();
    expect(screen.queryByText('Plants')).toBeNull();
    expect(screen.getByText('2 lists')).toBeTruthy();
    expect(screen.getByText('Bins')).toBeTruthy();

    const toggle = screen.getByRole('button', { name: 'Expand Home' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows them again when expanded', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Home' }));
    fireEvent.click(screen.getByRole('button', { name: 'Expand Home' }));

    expect(screen.getByText('Feed the cat')).toBeTruthy();
    expect(screen.queryByText('2 lists')).toBeNull();
    expect(screen.getByRole('button', { name: 'Collapse Home' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('hides the empty-space hint too, and says the space is empty', () => {
    data.lists = data.lists.filter((l) => l.spaceId !== 'flat');
    mount();
    expect(screen.getByText(/Nothing here yet/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse Flat' }));

    expect(screen.queryByText(/Nothing here yet/)).toBeNull();
    expect(screen.getByText('No lists')).toBeTruthy();
  });

  it('keeps the space name a link to the space, separate from the toggle', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Home' }));

    const link = screen.getByRole('link', { name: /Home/ });
    expect(link.getAttribute('href')).toBe('/s/home');
    // Not nested: a tap on the toggle must never also be a tap on the link.
    expect(within(link).queryByRole('button')).toBeNull();
  });

  it('remembers the fold across a reload on this device', () => {
    const first = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Home' }));
    first.unmount();

    mount();

    expect(screen.getByRole('button', { name: 'Expand Home' })).toBeTruthy();
    expect(screen.queryByText('Feed the cat')).toBeNull();
  });

  it('opens everything when what is stored is not readable', () => {
    window.localStorage.setItem('tally.collapsedSpaces', '{broken');
    mount();

    expect(screen.getByText('Feed the cat')).toBeTruthy();
    expect(screen.getByText('Bins')).toBeTruthy();
  });

  it('never offers to collapse the section of lists with no known space', () => {
    data.lists = [...data.lists, list('stray', 'Stray list', 'gone')];
    mount();

    expect(screen.getByText('Stray list')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^(Collapse|Expand) / })).toHaveLength(2);
  });
});
