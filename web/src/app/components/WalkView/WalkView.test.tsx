// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pairKey } from '../../lib/trails/walkingDistances';
import {
  recordOutcome,
  reverseWalk,
  withoutOutcome,
} from '../../lib/walk/walk';
import type { GeolocationState } from '../../useGeolocation';
import { mapStub } from '../Map/mapStub.test-support';
import {
  button,
  CACHES,
  FAR,
  figure,
  located,
  NEAR,
  NOW,
  OTHER,
  renderWalk,
  STARTED,
  walkWith,
} from './walkView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const SETTLE_MS = 600;
const fakeTimers = () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(NOW);
};
const wait = (milliseconds: number) =>
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
const settle = () => wait(SETTLE_MS);

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'vibrate');
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'userActivation');
  vi.unstubAllGlobals();
});

describe('guiding to the next cache', () => {
  it('names the target and shows how far and which way, north up without a heading', () => {
    renderWalk();
    const target = screen.getByTestId('walk-target');
    expect(
      within(target).getByRole('heading', { name: 'Row stop 1' }),
    ).toBeInTheDocument();
    expect(within(target).getByText('GCWALK1').parentElement).toHaveTextContent(
      'Next cache · GCWALK1',
    );
    expect(screen.getByTestId('walk-distance')).toHaveTextContent(/^98\s+m$/);
    expect(screen.getByText('east, 90°')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Arrow to the cache, 90° clockwise from north',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('No compass: north is up')).toBeInTheDocument();
    expect(screen.queryByTestId('walk-close')).not.toBeInTheDocument();
  });

  it('turns the arrow by the course while walking', () => {
    renderWalk({ location: located(9.4987, { gpsHeading: 45, speed: 1.4 }) });
    expect(screen.getByTestId('compass-arrow')).toHaveAttribute(
      'data-rotation',
      '45',
    );
    expect(
      screen.getByText('Direction from your movement'),
    ).toBeInTheDocument();
    expect(mapStub.props?.position?.heading).toBe(45);
  });

  it('points relative to the compass where the phone has one', () => {
    vi.stubGlobal(
      'DeviceOrientationEvent',
      function DeviceOrientationEvent() {},
    );
    renderWalk();
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('deviceorientation'), {
          webkitCompassHeading: 30,
        }),
      );
    });
    expect(screen.getByText('Compass')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Arrow to the cache, 60° clockwise from where you face',
      }),
    ).toBeInTheDocument();
  });

  it('explains a missing position', () => {
    const cases: [GeolocationState, RegExp][] = [
      [{ status: 'waiting' }, /Finding your position/],
      [{ status: 'denied' }, /Location access is blocked/],
      [{ status: 'unavailable' }, /not available right now/],
    ];
    for (const [location, text] of cases) {
      const { unmount } = renderWalk({ location });
      expect(screen.getByTestId('walk-location')).toHaveTextContent(text);
      expect(mapStub.props?.position).toBeUndefined();
      unmount();
    }
  });

  it('says when the cache is close and buzzes once for it', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrate,
      configurable: true,
    });
    const { rerenderWith } = renderWalk({ location: NEAR });
    expect(screen.getByTestId('walk-close')).toHaveTextContent("You're close");
    rerenderWith({ location: located(9.4999) });
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('keeps a live region for the close message, there before the message is', () => {
    const { rerenderWith } = renderWalk({ location: { status: 'waiting' } });
    const [region, ...others] = within(
      screen.getByTestId('walk-target'),
    ).getAllByRole('status');
    expect(others).toEqual([]);
    expect(region).toBeEmptyDOMElement();
    rerenderWith({ location: NEAR });
    expect(region).toContainElement(screen.getByTestId('walk-close'));
  });

  it('shows how old a lost fix is in place of its accuracy, and keeps the distance', () => {
    const { rerenderWith } = renderWalk();
    expect(screen.getByTestId('walk-fix')).toHaveTextContent(/^±6\s+m$/);
    rerenderWith({
      location: located(9.4987, {
        gpsHeading: 0,
        speed: 0,
        fixedAt: NOW.getTime() - 5 * 60_000,
      }),
    });
    expect(screen.getByTestId('walk-fix')).toHaveTextContent(
      /^Position 5\s+min old$/,
    );
    expect(screen.getByTestId('walk-distance')).toHaveTextContent(/^98\s+m$/);
  });

  it('offers the hint and the ways to the real cache', () => {
    renderWalk();
    fireEvent.click(button('Show hint'));
    expect(screen.getByText('Under the root')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cache page' })).toHaveAttribute(
      'href',
      'https://coord.info/GCWALK1',
    );
  });

  it("hides the next cache's hint again, whatever was shown for the last one", () => {
    const { rerenderWith } = renderWalk();
    fireEvent.click(button('Show hint'));
    expect(screen.getByText('Under the root')).toBeVisible();
    rerenderWith({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    expect(screen.getByText('In the hedge')).not.toBeVisible();
    expect(button('Show hint')).toHaveAttribute('aria-expanded', 'false');
  });

  it('turns the arrow the short way when the direction crosses north', () => {
    const walking = (gpsHeading: number) =>
      located(9.4987, { gpsHeading, speed: 1.4 });
    const { rerenderWith } = renderWalk({ location: walking(91) });
    const arrow = screen.getByTestId('compass-arrow');
    expect(arrow).toHaveAttribute('data-rotation', '359');
    rerenderWith({ location: walking(88) });
    expect(arrow).toHaveAttribute('data-rotation', '362');
    expect(arrow.style.transform).toMatch(/^rotate\(36[12](\.\d+)?deg\)$/);
    expect(
      screen.getByRole('img', {
        name: 'Arrow to the cache, 2° clockwise from where you face',
      }),
    ).toBeInTheDocument();
  });

  it('asks for the compass with a tap where the browser wants one', async () => {
    const requestPermission = vi
      .fn(() => Promise.resolve('granted'))
      .mockRejectedValueOnce(new DOMException('no tap', 'NotAllowedError'));
    vi.stubGlobal(
      'DeviceOrientationEvent',
      Object.assign(function DeviceOrientationEvent() {}, {
        requestPermission,
      }),
    );
    renderWalk();
    await act(() => Promise.resolve());
    await act(async () => fireEvent.click(button('Use the compass')));
    expect(requestPermission).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByRole('button', { name: 'Use the compass' }),
    ).not.toBeInTheDocument();
  });
});

describe('logging', () => {
  it('records found, not found and skip for the target', () => {
    fakeTimers();
    const { props } = renderWalk();
    settle();
    fireEvent.click(button('Found'));
    settle();
    fireEvent.click(button('Not found'));
    settle();
    fireEvent.click(button('Skip'));
    expect(vi.mocked(props.onRecord).mock.calls).toEqual([
      ['GCWALK1', 'found'],
      ['GCWALK1', 'dnf'],
      ['GCWALK1', 'skipped'],
    ]);
  });

  it('takes a second tap right after the first for a bounce, not for the next cache', () => {
    fakeTimers();
    const { props } = renderWalk();
    settle();
    for (const name of ['Found', 'Not found', 'Skip']) {
      vi.mocked(props.onRecord).mockClear();
      fireEvent.click(button(name));
      for (const other of ['Found', 'Not found', 'Skip']) {
        expect(button(other)).toHaveAttribute('aria-disabled', 'true');
        fireEvent.click(button(other));
      }
      wait(SETTLE_MS - 1);
      fireEvent.click(button(name));
      expect(props.onRecord).toHaveBeenCalledTimes(1);
      wait(1);
      expect(button(name)).toHaveAttribute('aria-disabled', 'false');
    }
  });

  it('takes the last outcome back at once, with no wait', () => {
    fakeTimers();
    const { props } = renderWalk({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    settle();
    fireEvent.click(button('Found'));
    fireEvent.click(button('Undo'));
    expect(props.onUndo).toHaveBeenCalledTimes(1);
  });

  it('undoes only once something was recorded', () => {
    fakeTimers();
    const { props, rerenderWith } = renderWalk();
    expect(button('Undo')).toBeDisabled();
    settle();
    rerenderWith({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    fireEvent.click(button('Undo'));
    expect(props.onUndo).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('heading', { name: 'Row stop 2' }),
    ).toBeInTheDocument();
  });

  it('turns the rest of the walk around', () => {
    const { props } = renderWalk();
    fireEvent.click(button('Reverse the remaining caches'));
    expect(props.onReverse).toHaveBeenCalledTimes(1);
  });
});

describe('live numbers', () => {
  it('counts progress, finds and DNFs, time, pace and time to go', () => {
    renderWalk({
      walk: walkWith([
        ['GCWALK1', 'found', '2026-06-01T10:10:00Z'],
        ['GCWALK2', 'dnf', '2026-06-01T10:20:00Z'],
      ]),
    });
    expect(screen.getByTestId('walk-progress')).toHaveTextContent('2/3');
    expect(
      screen.getByRole('progressbar', { name: 'Walk progress' }),
    ).toHaveAttribute('aria-valuenow', '2');
    expect(figure('Found / DNF')).toHaveTextContent('1 / 1');
    expect(figure('Time')).toHaveTextContent(/^30\s+min$/);
    expect(figure('Per hour')).toHaveTextContent('2.0');
    expect(figure('To go')).toHaveTextContent(/^\d+\s+min$/);
  });

  it('counts routed distances into the time to go, where known', () => {
    const { rerenderWith } = renderWalk({ location: { status: 'waiting' } });
    // Twice 300 m, times the detour factor, at 4 km/h, and three searches of 3 min.
    expect(figure('To go')).toHaveTextContent(/^21\s+min$/);
    rerenderWith({
      walkingDistances: new Map([[pairKey(CACHES[0], CACHES[2]), 4000]]),
    });
    expect(figure('To go')).toHaveTextContent(/^1\s+h\s+15\s+min$/);
  });

  it('shows no pace in the first minutes', () => {
    vi.setSystemTime(new Date('2026-06-01T10:05:00Z'));
    renderWalk();
    expect(figure('Per hour')).toHaveTextContent('–');
  });
});

describe('the map', () => {
  it('draws the walk with its target and keeps walker and target in view', () => {
    renderWalk();
    const tones = mapStub.props?.content.markers.map((marker) => [
      marker.code,
      marker.tone,
    ]);
    expect(tones).toContainEqual(['GCWALK1', 'target']);
    expect(
      mapStub.props?.background.map((marker) => [marker.code, marker.tone]),
    ).toEqual([['GCAWAY', 'other']]);
    expect(mapStub.props?.follow).toHaveLength(2);
    fireEvent.click(button('map pan'));
    expect(mapStub.props?.follow).toEqual([]);
    fireEvent.click(button('Show and follow my position'));
    expect(mapStub.props?.follow).toHaveLength(2);
  });

  it('leaves out the other caches on request', () => {
    const { props } = renderWalk({ showOtherCaches: false });
    expect(mapStub.props?.background).toEqual([]);
    fireEvent.click(button('Show caches outside trails'));
    expect(props.onToggleOtherCaches).toHaveBeenCalledTimes(1);
  });

  it('skips a code with no cache behind it', () => {
    renderWalk({ caches: CACHES.slice(1) });
    const tones = mapStub.props?.content.markers.map((marker) => [
      marker.code,
      marker.tone,
    ]);
    expect(tones?.map(([code]) => code).sort()).toEqual(['GCWALK2', 'GCWALK3']);
    expect(tones).toContainEqual(['GCWALK2', 'target']);
  });

  it('redraws only the guide line at each new position', () => {
    const { rerenderWith } = renderWalk();
    const before = mapStub.props;
    expect(before?.guideLine).toEqual([
      { latitude: 47.5, longitude: 9.4987 },
      CACHES[0],
    ]);
    rerenderWith({ location: NEAR });
    expect(mapStub.props?.guideLine[0]).toEqual({
      latitude: 47.5,
      longitude: 9.4998,
    });
    expect(mapStub.props?.content).toBe(before?.content);
    expect(mapStub.props?.background).toBe(before?.background);
  });

  it('draws no guide line without a position, or once the walk is over', () => {
    const { rerenderWith } = renderWalk({ location: { status: 'waiting' } });
    expect(mapStub.props?.guideLine).toEqual([]);
    rerenderWith({ location: FAR });
    expect(mapStub.props?.guideLine).toHaveLength(2);
    fireEvent.click(button('Finish'));
    expect(mapStub.props?.guideLine).toEqual([]);
  });

  it('leaves the view and the caches outside alone when an outcome is recorded, taken back or the walk turned', () => {
    const started = walkWith();
    const { rerenderWith } = renderWalk({ walk: started });
    const before = mapStub.props;
    expect(before?.frame?.points).toEqual(CACHES);
    const recorded = (['found', 'dnf', 'skipped'] as const).map((outcome) =>
      recordOutcome(started, 'GCWALK1', outcome, STARTED),
    );
    for (const walk of [...recorded, withoutOutcome(recorded[0], 'GCWALK1')]) {
      rerenderWith({ walk });
      expect(mapStub.props?.frame).toBe(before?.frame);
      expect(mapStub.props?.background).toBe(before?.background);
    }
    rerenderWith({ walk: reverseWalk(started) });
    expect(mapStub.props?.frame).toBe(before?.frame);
  });

  it('frames the whole walk again when it ends, and when it goes on', () => {
    renderWalk();
    const opened = mapStub.props?.frame;
    fireEvent.click(button('Finish'));
    const ended = mapStub.props?.frame;
    expect(ended).not.toBe(opened);
    expect(ended?.points).toEqual(CACHES);
    fireEvent.click(button('Resume walk'));
    expect(mapStub.props?.frame).not.toBe(ended);
    expect(mapStub.props?.frame?.points).toEqual(CACHES);
  });
});

describe('after a re-import dropped caches of the walk', () => {
  it('goes on with the next cache still imported, and counts only those', () => {
    const { rerenderWith } = renderWalk({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    expect(screen.getByTestId('walk-target-code')).toHaveTextContent('GCWALK2');

    rerenderWith({ caches: [CACHES[2], OTHER] });

    expect(screen.getByTestId('walk-target-code')).toHaveTextContent('GCWALK3');
    expect(screen.getByTestId('walk-progress')).toHaveTextContent('1/2');
  });

  it('ends with the summary once nothing still imported is open', () => {
    renderWalk({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
      caches: [CACHES[0], OTHER],
    });
    expect(screen.getByTestId('walk-summary')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /resume/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('walk-progress')).toHaveTextContent('1/1');
  });
});

describe('focus', () => {
  const heading = (name: string) => screen.getByRole('heading', { name });

  it('lands on the target when the walk starts, and on the summary when it ends', () => {
    renderWalk();
    expect(heading('Row stop 1')).toHaveFocus();
    fireEvent.click(button('Finish'));
    expect(heading('Walk finished early')).toHaveFocus();
    fireEvent.click(button('Resume walk'));
    expect(heading('Row stop 1')).toHaveFocus();
  });

  it('stays on Found while the next target comes up', () => {
    const { rerenderWith } = renderWalk();
    button('Found').focus();
    rerenderWith({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    expect(heading('Row stop 2')).not.toHaveFocus();
    expect(button('Found')).toHaveFocus();
  });

  it('has the next target announced and scrolled to, in the same live region', () => {
    const scrolledTo: Element[] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (
      this: Element,
    ) {
      scrolledTo.push(this);
    });
    const { rerenderWith } = renderWalk();
    const region = heading('Row stop 1').parentElement!;
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveAttribute('aria-atomic', 'true');
    scrolledTo.length = 0;
    rerenderWith({ location: NEAR });
    expect(scrolledTo).toEqual([]);
    rerenderWith({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    expect(heading('Row stop 2').parentElement).toBe(region);
    expect(region).toHaveTextContent('Next cache · GCWALK2Row stop 2');
    expect(scrolledTo).toEqual([region]);
  });

  it('is left alone when a walk is resumed on page load, before any tap', () => {
    Object.defineProperty(navigator, 'userActivation', {
      value: { hasBeenActive: false },
      configurable: true,
    });
    renderWalk();
    expect(heading('Row stop 1')).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });
});
