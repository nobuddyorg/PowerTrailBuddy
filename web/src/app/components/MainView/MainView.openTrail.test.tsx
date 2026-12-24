// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Trail } from '../../lib/trails/types';
import {
  makeApp,
  makeCache,
  makeCaches,
  makeTrail,
} from '../fixtures.test-support';
import { mapStub } from '../Map/mapStub.test-support';
import { renderMainView } from './mainView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const OPENED = makeTrail({ id: 'GCONE1-4', caches: makeCaches(4, 'GCONE') });
/** The opened trail once its first cache is marked, under the id that gives it. */
const CONTINUED = makeTrail({
  id: 'GCONE2-3',
  caches: OPENED.caches.slice(1),
});
/** About 33 m north of the opened trail's second cache, too difficult for the settings. */
const HARD_ONE = makeCache({
  code: 'GCHARD',
  name: 'Hard one nearby',
  difficulty: 4,
  latitude: 47.5003,
  longitude: 9.502,
});
const OTHER = makeTrail({ id: 'other', caches: makeCaches(3, 'GCTWO') });

/** The opened trail once its last cache is marked, found again from its other end. */
const TURNED = makeTrail({
  id: 'GCONE1-3',
  caches: OPENED.caches.slice(0, 3).reverse(),
});

const APP_CACHES = [...OPENED.caches, ...OTHER.caches, HARD_ONE];

function renderMain() {
  const { props, marks, rerenderWith } = renderMainView({
    app: makeApp({ caches: APP_CACHES }),
    trails: [OPENED, OTHER],
  });
  return {
    props,
    marks,
    rerenderWith: (trails: Trail[]) => rerenderWith({ trails }),
  };
}

const press = (element: HTMLElement) => {
  element.focus();
  fireEvent.click(element);
};
const button = (name: string) => screen.getByRole('button', { name });
const rows = () => screen.getAllByTestId('trail-cache');
const title = () => screen.getByTestId('trail-detail-title');
const selectedLines = () =>
  mapStub.props?.content.lines
    .filter((line) => line.tone === 'selected')
    .map((line) => line.trailId);

beforeEach(() => {
  localStorage.setItem('lang', 'en');
});

describe('a trail left open while the trails change', () => {
  it('stays open and selected without the cache that left it, and starts that walk', () => {
    const { props, rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    expect(title()).toHaveTextContent('Trail #1');

    rerenderWith([OTHER, CONTINUED]);

    expect(title()).toHaveTextContent('Trail #2');
    expect(rows()).toHaveLength(3);
    expect(selectedLines()).toEqual(['GCONE2-3']);
    press(button('Start walk'));
    expect(props.app.startWalk).toHaveBeenCalledWith(
      CONTINUED,
      expect.anything(),
    );
  });

  it('keeps its direction when the search finds what is left from the other end', () => {
    const { props, rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    const forwards = OPENED.caches.slice(0, 3);

    rerenderWith([TURNED, OTHER]);

    expect(rows().map((row) => row.textContent)).toEqual(
      forwards.map(({ code }) => expect.stringContaining(code) as unknown),
    );
    expect(mapStub.props?.content.lines.at(-1)?.points).toEqual(forwards);
    expect(mapStub.props?.content.badges[0]).toMatchObject(forwards[0]);
    press(button('Start walk'));
    expect(props.app.startWalk).toHaveBeenCalledWith(
      { ...TURNED, caches: forwards },
      { reversed: false, caches: forwards },
    );

    // Back at the list, it is as the search found it.
    press(screen.getByTestId('trail-back'));
    expect(mapStub.props?.content.badges[0]).toMatchObject(TURNED.caches[0]);
  });

  it('is not drawn anew for a new position, also once turned back to its direction', () => {
    const { rerenderWith } = renderMainView({
      app: makeApp({ caches: APP_CACHES }),
      trails: [OPENED, OTHER],
    });
    press(screen.getAllByTestId('trail-card')[0]);
    const trails = [TURNED, OTHER];
    rerenderWith({ trails });
    const drawn = mapStub.props?.content;
    rerenderWith({
      trails,
      location: {
        status: 'located',
        position: { latitude: 47.5, longitude: 9.5 },
        accuracyMeters: 8,
        gpsHeading: 45,
        speed: 1.5,
        fixedAt: 0,
      },
    });
    expect(mapStub.props?.position).toBeDefined();
    expect(mapStub.props?.content).toBe(drawn);
  });

  it('is there on Back from a cache marked meanwhile', () => {
    const { rerenderWith } = renderMain();
    press(button('map trail GCONE1-4'));
    press(button('map cache GCONE1'));
    rerenderWith([CONTINUED, OTHER]);
    press(screen.getByTestId('cache-back'));
    expect(title()).toHaveTextContent('Trail #1');
    expect(rows()).toHaveLength(3);
  });

  it('is only framed again when its line is tapped, not opened anew', () => {
    const { rerenderWith } = renderMain();
    press(button('map trail GCONE1-4'));
    press(button('Reverse'));
    rerenderWith([CONTINUED, OTHER]);
    const framed = mapStub.props!.frame!.id;

    press(button('map trail GCONE2-3'));

    expect(mapStub.props!.frame).toEqual({
      id: framed + 1,
      points: CONTINUED.caches,
    });
    expect(button('Reverse')).toHaveAttribute('aria-pressed', 'true');
  });

  it('takes the focus to its title when the marked row leaves with the button pressed', () => {
    const { marks, rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    press(screen.getAllByTestId('trail-cache-toggle')[0]);
    press(button('Mark as found'));
    expect(marks.markFound).toHaveBeenCalledWith('GCONE1');
    rerenderWith([CONTINUED, OTHER]);
    expect(title()).toHaveFocus();
  });

  it('leaves the focus alone when the row it is on stays', () => {
    const { rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    const kept = screen.getAllByTestId('trail-cache-toggle')[1];
    press(kept);
    rerenderWith([CONTINUED, OTHER]);
    expect(kept).toHaveFocus();
  });

  it('leaves the focus on the map when the row last used has gone', () => {
    const { rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    press(screen.getAllByTestId('trail-cache-toggle')[0]);
    button('map pan').focus();
    rerenderWith([CONTINUED, OTHER]);
    expect(button('map pan')).toHaveFocus();
  });
});

describe('what was chosen for a trail', () => {
  const add = () => button('Add Hard one nearby to the walk');
  const pressed = () =>
    [add(), button('Reverse')].map((each) => each.ariaPressed);
  const choose = () => {
    press(add());
    press(button('Reverse'));
  };

  it('is still chosen after a look at a cache, and starts the walk with it', () => {
    const { props } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    choose();
    press(screen.getByTestId('trail-pickup-open'));
    press(screen.getByTestId('cache-back'));
    expect(pressed()).toEqual(['true', 'true']);
    press(button('Start walk'));
    expect(props.app.startWalk).toHaveBeenCalledWith(OPENED, {
      reversed: true,
      caches: expect.arrayContaining([HARD_ONE]) as unknown,
    });
  });

  it('is on the walk started from one of its caches', () => {
    const { props } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    choose();
    press(button('map cache GCONE3'));
    press(button('Start the walk here'));
    expect(props.app.startWalk).toHaveBeenLastCalledWith(OPENED, {
      reversed: true,
      fromCode: 'GCONE3',
      caches: [
        ...OPENED.caches.slice(0, 2),
        HARD_ONE,
        ...OPENED.caches.slice(2),
      ],
    });

    // Another trail's walk has nothing to do with it.
    press(button('map cache GCTWO2'));
    press(button('Start the walk here'));
    expect(props.app.startWalk).toHaveBeenLastCalledWith(OTHER, {
      fromCode: 'GCTWO2',
    });
  });

  it('is on the walk started from a cache of the trail found again from its other end', () => {
    const { props, rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    choose();
    rerenderWith([TURNED, OTHER]);
    press(button('map cache GCONE3'));
    press(button('Start the walk here'));
    const [first, second, third] = OPENED.caches;
    expect(props.app.startWalk).toHaveBeenLastCalledWith(
      { ...TURNED, caches: [first, second, third] },
      {
        reversed: true,
        fromCode: 'GCONE3',
        caches: [first, second, HARD_ONE, third],
      },
    );
  });

  it('is still chosen when a cache left the trail', () => {
    const { rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    choose();
    rerenderWith([CONTINUED, OTHER]);
    expect(pressed()).toEqual(['true', 'true']);
  });

  it('is still chosen when the trail is opened again from one of its caches', () => {
    const { rerenderWith } = renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    choose();
    rerenderWith([CONTINUED, OTHER]);
    press(button('map cache GCONE3'));
    expect(selectedLines()).toEqual([]);
    press(screen.getByTestId('cache-trail'));
    expect(rows()).toHaveLength(3);
    expect(pressed()).toEqual(['true', 'true']);
  });

  it('belongs to that trail alone', () => {
    renderMain();
    press(button('map trail GCONE1-4'));
    press(button('Reverse'));
    press(button('map trail other'));
    expect(button('Reverse')).toHaveAttribute('aria-pressed', 'false');
    press(button('map trail GCONE1-4'));
    expect(button('Reverse')).toHaveAttribute('aria-pressed', 'true');
  });

  it('is forgotten back at the list', () => {
    renderMain();
    press(screen.getAllByTestId('trail-card')[0]);
    choose();
    press(screen.getByTestId('trail-back'));
    press(screen.getAllByTestId('trail-card')[0]);
    expect(pressed()).toEqual(['false', 'false']);
  });
});
