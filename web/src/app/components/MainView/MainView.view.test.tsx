// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeApp, makeCaches, makeTrail } from '../fixtures.test-support';
import { mapStub } from '../Map/mapStub.test-support';
import { renderMainView } from './mainView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const FIRST = makeTrail({ id: 'first', caches: makeCaches(3, 'GCONE') });
const SECOND = makeTrail({ id: 'second', caches: makeCaches(3, 'GCTWO') });
const TRAILS = [FIRST, SECOND];
const CACHES = TRAILS.flatMap(({ caches }) => caches);
/** A trail of caches no longer imported. */
const LEFT_OVER = makeTrail({ id: 'old', caches: makeCaches(3, 'GCOLD') });

const framed = () => mapStub.props?.frame;
const press = (element: HTMLElement) => {
  element.focus();
  fireEvent.click(element);
};
const tap = (name: string) => press(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.setItem('lang', 'en');
});

describe('the first view of the map, while the trails are those before a change', () => {
  it('leaves out the trails whose caches have gone, and shows the new ones once found', () => {
    const { rerenderWith } = renderMainView({
      app: makeApp({ caches: CACHES }),
      trails: [LEFT_OVER, FIRST],
      pending: true,
    });
    expect(framed()?.points).toEqual(FIRST.caches);

    rerenderWith({ trails: TRAILS, pending: false });
    expect(framed()?.points).toEqual(CACHES);
  });

  it('shows the caches when none of the trails is left', () => {
    renderMainView({
      app: makeApp({ caches: CACHES }),
      trails: [LEFT_OVER],
      pending: true,
    });
    expect(framed()?.points).toEqual(CACHES);
  });

  it('stays on a trail opened meanwhile', () => {
    const { rerenderWith } = renderMainView({
      app: makeApp({ caches: CACHES }),
      trails: [FIRST],
      pending: true,
    });
    tap('map trail first');
    const chosen = framed();

    rerenderWith({ trails: TRAILS, pending: false });
    expect(framed()).toBe(chosen);
  });
});
