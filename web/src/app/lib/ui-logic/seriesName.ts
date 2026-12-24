import type { Geocache } from '../geocache/types';
import { compareCodes } from '../trails/compareCodes';

/** A cache's place in its series: "7", "#07", "7/40", "(7)". */
const NUMBER = /[([]?#?\d+(?:\s*\/\s*\d+)?[)\]]?/g;

/** From the first to the last character that is no separator; three or more, as fewer name nothing. */
const STEM = /[^\s\-–—_:.,;|/#][\s\S]+[^\s\-–—_:.,;|/#]/u;

/** The names the cache's series may have: its own without its first number, and without its last. */
function stemsOf({ name }: Geocache): ReadonlySet<string> {
  const numbers = [...name.matchAll(NUMBER)];
  const candidates =
    numbers.length === 0
      ? [name]
      : [numbers[0], numbers[numbers.length - 1]].map(
          ({ 0: { length }, index }) =>
            `${name.slice(0, index)} ${name.slice(index + length)}`,
        );
  return new Set(
    candidates.flatMap(
      (candidate) => STEM.exec(candidate.replaceAll(/\s+/g, ' ')) ?? [],
    ),
  );
}

/** The name more than half of the caches share but for their numbers, as in "Feldweg-Runde 07"; empty when there is none. */
export function seriesName(caches: readonly Geocache[]): string {
  const counts = new Map<string, number>();
  for (const cache of caches) {
    for (const stem of stemsOf(cache)) {
      counts.set(stem, (counts.get(stem) ?? 0) + 1);
    }
  }
  let best = '';
  let bestCount = caches.length / 2;
  // In plain string order, so the first of two as frequent wins whatever the order of the caches.
  for (const stem of [...counts.keys()].sort(compareCodes)) {
    const count = counts.get(stem)!;
    if (count > bestCount) {
      best = stem;
      bestCount = count;
    }
  }
  return best;
}
