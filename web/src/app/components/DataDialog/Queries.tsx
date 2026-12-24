'use client';

import { useMemo, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import {
  storedQueries,
  type StoredQuery,
} from '../../lib/geocache/storedQueries';
import type { Geocache } from '../../lib/geocache/types';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon } from '../Icon';
import { ICON_BUTTON_CLASSES } from '../ui/classes';

interface QueriesProps {
  caches: readonly Geocache[];
  onRemove: (source: string) => void;
}

/** The imported queries, each one to remove alone; nothing when no cache names one. */
export function Queries({ caches, onRemove }: QueriesProps) {
  const { t, tCount } = useI18n();
  const queries = useMemo(() => storedQueries(caches), [caches]);
  const [removing, setRemoving] = useState<StoredQuery>();
  if (queries.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t('queries.title')}</h3>
      <ul className="divide-y divide-border rounded-xl ring-1 ring-border">
        {queries.map((query) => (
          <li
            key={query.source}
            data-testid="stored-query"
            className="flex items-center gap-2 py-1 pl-3 text-sm"
          >
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{query.source}</p>
              <p className="break-words text-muted-foreground">
                {tCount('queries.holds', {
                  count: query.cacheCount,
                  example: query.exampleName,
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRemoving(query)}
              aria-label={t('queries.remove', { query: query.source })}
              data-testid="remove-query"
              className={ICON_BUTTON_CLASSES}
            >
              <Icon name="trash" />
            </button>
          </li>
        ))}
      </ul>
      {removing && (
        <ConfirmDialog
          title={t('queries.confirmTitle', { query: removing.source })}
          message={tCount('queries.confirmMessage', {
            count: removing.ownCacheCount,
          })}
          confirmLabel={t('queries.confirm')}
          onConfirm={() => {
            setRemoving(undefined);
            onRemove(removing.source);
          }}
          onCancel={() => setRemoving(undefined)}
        />
      )}
    </section>
  );
}
