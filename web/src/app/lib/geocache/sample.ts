import type { Geocache } from './types';

/** The queries of the bundled sample, named as `sourceName` names the files in public/sample/. */
export const SAMPLE_SOURCES = [
  'powertrail-sample',
  'powertrail-sample-wpts',
] as const;

const SAMPLE_SOURCE_NAMES: ReadonlySet<string> = new Set(SAMPLE_SOURCES);

/** True for an invented cache of the sample that no query of the user's own lists too. */
export function isSampleOnly({ sources }: Geocache): boolean {
  return (
    sources.length > 0 &&
    sources.every((source) => SAMPLE_SOURCE_NAMES.has(source))
  );
}
