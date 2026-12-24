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

describe('the scrolled panel', () => {
  /** What was scrolled into view, and to which edge, since the last call. */
  function watchScrolling() {
    const scrolled: [Element, unknown][] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (
      this: Element,
      options,
    ) {
      scrolled.push([this, options]);
    });
    return () => scrolled.splice(0);
  }

  it('shows a trail from its top, and its card again on Back', () => {
    const scrolled = watchScrolling();
    renderMainView({ app: makeApp({ caches: CACHES }), trails: TRAILS });
    scrolled();

    press(screen.getAllByTestId('trail-card')[1]);
    const [[panel, edge], ...others] = scrolled();
    expect(panel).toContainElement(screen.getByTestId('trail-detail'));
    expect(edge).toBeUndefined();
    expect(others).toEqual([]);

    press(screen.getByTestId('trail-back'));
    expect(scrolled()).toEqual([
      [screen.getAllByTestId('trail-card')[1], { block: 'nearest' }],
    ]);
  });

  it('shows the card again on Back also when a cache left the trail, and its id changed', () => {
    const scrolled = watchScrolling();
    const { rerenderWith } = renderMainView({
      app: makeApp({ caches: CACHES }),
      trails: TRAILS,
    });
    press(screen.getAllByTestId('trail-card')[1]);
    const left = makeTrail({ id: 'left', caches: SECOND.caches.slice(1) });
    rerenderWith({ trails: [FIRST, left] });
    scrolled();

    press(screen.getByTestId('trail-back'));
    const card = screen.getAllByTestId('trail-card')[1];
    expect(card).toHaveFocus();
    expect(scrolled()).toEqual([[card, { block: 'nearest' }]]);
  });

  it('shows a trail from its top when the map opened it, which keeps the focus', () => {
    const scrolled = watchScrolling();
    renderMainView({ app: makeApp({ caches: CACHES }), trails: TRAILS });
    scrolled();
    tap('map trail second');
    expect(scrolled()).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'map trail second' }),
    ).toHaveFocus();
  });

  it('stays where it is when a cache leaves the open trail', () => {
    const scrolled = watchScrolling();
    const { rerenderWith } = renderMainView({
      app: makeApp({ caches: CACHES }),
      trails: TRAILS,
    });
    press(screen.getAllByTestId('trail-card')[0]);
    scrolled();
    const left = makeTrail({ id: 'left', caches: FIRST.caches.slice(1) });
    rerenderWith({ trails: [left, SECOND] });
    expect(screen.getAllByTestId('trail-cache')).toHaveLength(2);
    expect(scrolled()).toEqual([]);
  });
});
