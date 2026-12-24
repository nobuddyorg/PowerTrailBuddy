// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WalkOutcome } from '../../lib/walk/walk';
import { button, CACHES, renderWalk, walkWith } from './walkView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const AT = '2026-06-01T10:10:00Z';
const recorded = (...outcomes: WalkOutcome[]) =>
  walkWith(outcomes.map((outcome, index) => [CACHES[index].code, outcome, AT]));
const tapOnMap = (code: string) => fireEvent.click(button(`map cache ${code}`));

beforeEach(() => localStorage.setItem('lang', 'en'));

describe('a tap on a cache on the map', () => {
  it('makes a later cache the next one, says so, and offers to take it back', () => {
    const { props } = renderWalk();
    tapOnMap('GCWALK3');
    expect(vi.mocked(props.onHeadFor).mock.calls).toEqual([['GCWALK3']]);
    expect(screen.getByTestId('toast')).toHaveTextContent('Next: Row stop 3');
    const [{ value: takeBack }] = vi.mocked(props.onHeadFor).mock.results;
    expect(takeBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('toast-action'));
    expect(takeBack).toHaveBeenCalledTimes(1);
  });

  it('goes back to a skipped cache, once the walk is complete too', () => {
    const { props, rerenderWith } = renderWalk({ walk: recorded('skipped') });
    tapOnMap('GCWALK1');
    rerenderWith({ walk: recorded('skipped', 'found', 'dnf') });
    expect(screen.getByTestId('walk-summary')).toBeInTheDocument();
    tapOnMap('GCWALK1');
    expect(vi.mocked(props.onHeadFor).mock.calls).toEqual([
      ['GCWALK1'],
      ['GCWALK1'],
    ]);
  });

  it('does nothing for the next cache, one already logged, or one outside the walk', () => {
    const { props } = renderWalk({ walk: recorded('found') });
    for (const code of ['GCWALK1', 'GCWALK2', 'GCAWAY']) tapOnMap(code);
    expect(props.onHeadFor).not.toHaveBeenCalled();
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('does nothing on the summary of a walk finished early, which is resumed first', () => {
    const { props } = renderWalk();
    fireEvent.click(button('Finish'));
    tapOnMap('GCWALK3');
    expect(props.onHeadFor).not.toHaveBeenCalled();
  });
});

describe('the skipped caches at the end', () => {
  const skippedButton = () => screen.queryByTestId('walk-skipped');

  it('can be fetched from the summary', () => {
    const { props, rerenderWith } = renderWalk({
      walk: recorded('skipped', 'found', 'skipped'),
    });
    expect(skippedButton()).toHaveTextContent('Fetch the 2 skipped caches');
    fireEvent.click(skippedButton()!);
    expect(props.onReopenSkipped).toHaveBeenCalledTimes(1);
    rerenderWith({ walk: recorded('skipped', 'found', 'dnf') });
    expect(skippedButton()).toHaveTextContent('Fetch the skipped cache');
  });

  it('are not offered with none skipped, none still imported, or others still open', () => {
    const { rerenderWith } = renderWalk({
      walk: recorded('found', 'found', 'dnf'),
    });
    expect(skippedButton()).not.toBeInTheDocument();
    rerenderWith({
      walk: recorded('skipped', 'found', 'dnf'),
      caches: CACHES.slice(1),
    });
    expect(skippedButton()).not.toBeInTheDocument();
    rerenderWith({ walk: recorded('skipped', 'found') });
    fireEvent.click(button('Finish'));
    expect(button('Resume walk')).toBeInTheDocument();
    expect(skippedButton()).not.toBeInTheDocument();
  });
});
