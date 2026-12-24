'use client';

import { useCallback, useState } from 'react';

import type { OpenedTrail } from '../../lib/ui-logic/followTrail';

type TrailView = { kind: 'trail' } & OpenedTrail;

export type PanelView =
  { kind: 'list' } | TrailView | { kind: 'cache'; code: string };

const LIST: PanelView = { kind: 'list' };
const NO_TRAIL: TrailView = { kind: 'trail', trailId: '', codes: [] };

/** One string per view; the card or row that opens a view carries it as `data-focus-key`, for Back to return focus to. */
export function viewKey(
  view:
    Exclude<PanelView, { kind: 'trail' }> | { kind: 'trail'; trailId: string },
): string {
  if (view.kind === 'trail') return `trail:${view.trailId}`;
  if (view.kind === 'cache') return `cache:${view.code}`;
  return 'list';
}

interface PanelState {
  stack: PanelView[];
  /** The key Back was told the view it left has now, '' after anything else. */
  returnFocus: string;
}

/** What the side panel or bottom sheet shows, with a back stack: list → trail → cache. */
export function usePanel() {
  const [{ stack, returnFocus }, setState] = useState<PanelState>({
    stack: [LIST],
    returnFocus: '',
  });
  const view = stack[stack.length - 1];
  // The trail in view or, under a cache, the one Back leads to.
  const openedTrail =
    stack.findLast((each) => each.kind === 'trail') ?? NO_TRAIL;

  const open = useCallback((next: PanelView) => {
    setState((current) => {
      const top = current.stack[current.stack.length - 1];
      if (viewKey(top) === viewKey(next)) return current;
      // Another trail or cache replaces the one shown rather than piling up behind it.
      const below =
        top.kind === next.kind ? current.stack.slice(0, -1) : current.stack;
      return { stack: [...below, next], returnFocus: '' };
    });
  }, []);

  // Told the key, as an open trail's id can have changed since, and its card's key with it.
  const back = useCallback(
    (returnFocus: string) =>
      setState((current) =>
        current.stack.length > 1
          ? { stack: current.stack.slice(0, -1), returnFocus }
          : current,
      ),
    [],
  );
  // Straight above the list, back is the way to every trail rather than to another view.
  return {
    view,
    openedTrail,
    backToList: stack.length === 2,
    returnFocus,
    open,
    back,
  };
}
