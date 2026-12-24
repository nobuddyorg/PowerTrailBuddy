'use client';

import { useEffect, useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import type { Coordinates } from '../../lib/geocache/types';
import { exclusionReasons } from '../../lib/trails/filterCaches';
import {
  pickupsFor,
  withPickups,
  type PickupInput,
} from '../../lib/trails/pickups';
import type { Trail } from '../../lib/trails/types';
import type { FollowedTrail } from '../../lib/ui-logic/followTrail';
import type { TrailCard } from '../../lib/ui-logic/trailCards';
import type { TimeBudget, TrailFilter } from '../../lib/ui-logic/trailSort';
import type { AppState } from '../../useAppState';
import type { GeolocationState } from '../../useGeolocation';
import type { RouteCheck } from '../../useWalkingDistances';
import type { WalkStart } from '../../useWalkActions';
import { CacheDetails } from '../CacheDetails';
import type { Membership } from '../CacheDetails/TrailMembership';
import { Icon } from '../Icon';
import { RouteStatus } from '../RouteStatus';
import { CacheSearch } from '../Search';
import { TrailDetail } from '../TrailDetail';
import { TrailList } from '../TrailList';
import { buttonClasses } from '../ui/classes';
import { focusQuietly, mayTakeFocus } from '../ui/focus';
import type { PanelView } from './usePanel';
import type { TrailPlan } from './useTrailPlans';

interface PanelContentProps {
  app: AppState;
  view: PanelView;
  /** The trail in view or under the cache in view, as it is now. */
  opened: FollowedTrail;
  /** Its direction and the caches added to it. */
  plan: TrailPlan;
  onPlanChange: (plan: TrailPlan) => void;
  /** After Back, the `data-focus-key` of the card or row that opened the view left. */
  returnFocus: string;
  backToList: boolean;
  onBack: () => void;
  trails: readonly Trail[];
  cards: readonly TrailCard[];
  pending: boolean;
  routeCheck: RouteCheck;
  timeBudget: TimeBudget;
  onTimeBudgetChange: (budget: TimeBudget) => void;
  /** What a trail needs to find the caches close to it. */
  pickupInput: PickupInput;
  filters: readonly TrailFilter[];
  onFiltersChange: (filters: TrailFilter[]) => void;
  position?: Coordinates;
  locationStatus: GeolocationState['status'];
  onNeedPosition: () => void;
  onSearchFocus: () => void;
  onSelectTrail: (trailId: string) => void;
  onSelectCache: (code: string) => void;
  onOpenSettings: () => void;
}

function Gone({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  return (
    <div className="space-y-3 py-2">
      <p className="text-sm text-muted-foreground">{t('panel.gone')}</p>
      <button
        type="button"
        onClick={onBack}
        className={buttonClasses('secondary')}
      >
        <Icon name="back" />
        {t('common.back')}
      </button>
    </div>
  );
}

/** The direction and the caches added, for a walk started from a cache of the trail they were chosen for. */
function plannedStart(
  { opened, plan, pickupInput }: PanelContentProps,
  trail: Trail,
): WalkStart {
  if (opened.kind === 'gone' || opened.trail !== trail) return {};
  const pickups = pickupsFor(trail, pickupInput).filter(({ cache }) =>
    plan.added.has(cache.code),
  );
  return {
    reversed: plan.reversed,
    caches: withPickups(trail, { ...pickupInput, pickups }).caches,
  };
}

/** The panel's current view: the trail list with search, one trail, or one cache. */
function CurrentView(props: PanelContentProps) {
  const { app, view, trails, position, onBack, onSelectTrail, onSelectCache } =
    props;
  const { t, tCount } = useI18n();

  if (view.kind === 'trail') {
    // A walk found here, or new settings, can remove the trail being looked at.
    if (props.opened.kind === 'gone') return <Gone onBack={onBack} />;
    const { trail, rank } = props.opened;
    return (
      <TrailDetail
        key={view.trailId}
        trail={trail}
        rank={rank}
        position={position}
        pickupInput={props.pickupInput}
        plan={props.plan}
        onPlanChange={props.onPlanChange}
        onBack={onBack}
        onStartWalk={(start) => app.startWalk(trail, start)}
        onOpenCache={onSelectCache}
      />
    );
  }

  if (view.kind === 'cache') {
    const cache = app.caches.find((each) => each.code === view.code);
    if (!cache) return <Gone onBack={onBack} />;
    const trail = trails.find((each) =>
      each.caches.some((member) => member.code === cache.code),
    );
    const membership: Membership = trail
      ? { kind: 'on-trail', trail, rank: trails.indexOf(trail) + 1 }
      : {
          kind: 'left-out',
          // Ignored caches leave the trails the same way found ones do.
          reasons: exclusionReasons(cache, {
            settings: app.settings,
            locallyFound: new Set([...app.locallyFound, ...app.ignored]),
          }),
          settings: app.settings,
        };
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={onBack}
          data-testid="cache-back"
          className={buttonClasses('ghost', '-ml-2')}
        >
          <Icon name="back" />
          {props.backToList ? t('panel.toList') : t('common.back')}
        </button>
        <CacheDetails
          cache={cache}
          position={position}
          membership={membership}
          onOpenTrail={onSelectTrail}
          onStartWalkHere={(onTrail) =>
            app.startWalk(onTrail, {
              ...plannedStart(props, onTrail),
              fromCode: cache.code,
            })
          }
          onOpenSettings={props.onOpenSettings}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p data-testid="cache-count" className="text-sm text-muted-foreground">
        {tCount('main.cacheCount', { count: app.caches.length })}
      </p>
      <CacheSearch
        caches={app.caches}
        onFocus={props.onSearchFocus}
        onSelect={onSelectCache}
      />
      <TrailList
        cards={props.cards}
        trailCount={trails.length}
        pending={props.pending}
        sort={app.preferences.sort}
        timeBudget={props.timeBudget}
        onTimeBudgetChange={props.onTimeBudgetChange}
        filters={props.filters}
        locationStatus={props.locationStatus}
        onNeedPosition={props.onNeedPosition}
        onSortChange={(sort) => app.setPreferences({ sort })}
        onFiltersChange={props.onFiltersChange}
        onSelect={onSelectTrail}
        onOpenSettings={props.onOpenSettings}
      />
      <RouteStatus check={props.routeCheck} />
    </div>
  );
}

/** After Back, the card or row the view was opened from; else the view's heading; else the panel itself. */
function focusTarget(panel: HTMLElement, returnFocus: string): HTMLElement {
  const origin = [
    ...panel.querySelectorAll<HTMLElement>('[data-focus-key]'),
  ].find((element) => element.dataset.focusKey === returnFocus);
  return (
    origin ?? panel.querySelector<HTMLElement>('[data-view-heading]') ?? panel
  );
}

/** The current view, with focus and scroll position moved to it whenever it changes, so keyboard and screen-reader users follow along. */
export function PanelContent(props: PanelContentProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const focused = useRef<Element>(null);
  const { view, returnFocus, trails } = props;
  useEffect(() => {
    const panel = panelRef.current!;
    const target = focusTarget(panel, returnFocus);
    if (mayTakeFocus(panel)) focusQuietly(target);
    // The panel scrolls as one, so the next view would start wherever the last one was scrolled to.
    if (target.dataset.focusKey) target.scrollIntoView({ block: 'nearest' });
    else panel.scrollIntoView();
  }, [view, returnFocus]);
  useEffect(() => {
    const panel = panelRef.current!;
    const remember = () => {
      focused.current = document.activeElement;
    };
    panel.addEventListener('focusin', remember);
    return () => panel.removeEventListener('focusin', remember);
  }, []);
  // A cache marked in the trail's list leaves it, and takes the focused button along.
  useEffect(() => {
    const lost = focused.current?.isConnected === false;
    if (lost && document.activeElement === document.body)
      focusQuietly(focusTarget(panelRef.current!, ''));
  }, [trails]);
  return (
    <div ref={panelRef} tabIndex={-1} className="scroll-mt-4 outline-none">
      <CurrentView {...props} />
    </div>
  );
}
