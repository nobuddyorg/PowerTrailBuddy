const DATE_TIME =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

/** The moment a GPX `<time>` names, to the second and in UTC when it gives no zone; NaN when unreadable. */
export function gpxTime(text: string): number {
  const match = DATE_TIME.exec(text);
  if (!match) return Number.NaN;
  // The fraction is dropped: Pocket Queries write seven digits, more than every engine has to parse.
  const [, moment, zone = 'Z'] = match;
  return Date.parse(`${moment}${zone}`);
}
