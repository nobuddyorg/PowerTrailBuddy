import type { WalkState } from '../walk/walk';

/** What a day out changes, as opposed to the caches and the settings. */
export interface Progress {
  walk: WalkState | undefined;
  locallyFound: ReadonlySet<string>;
  ignored: ReadonlySet<string>;
}

const sameCodes = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((code) => b.has(code));

const sameWalk = (a: Progress['walk'], b: Progress['walk']): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Only the stored parts that differ from the shown ones, so taking them over finds no trail and draws no map again for nothing. */
export function changedProgress(
  shown: Progress,
  stored: Progress,
): Partial<Progress> {
  return {
    ...(!sameWalk(shown.walk, stored.walk) && { walk: stored.walk }),
    ...(!sameCodes(shown.locallyFound, stored.locallyFound) && {
      locallyFound: stored.locallyFound,
    }),
    ...(!sameCodes(shown.ignored, stored.ignored) && {
      ignored: stored.ignored,
    }),
  };
}
