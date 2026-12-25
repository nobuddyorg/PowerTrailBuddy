'use client';

import { useMemo, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import type { Geocache } from '../../lib/geocache/types';
import type { TrailSettings } from '../../lib/trails/types';
import {
  legMetersFor,
  type WalkingDistances,
} from '../../lib/trails/walkingDistances';
import { remainingWalkMinutes } from '../../lib/ui-logic/walkStats';
import { startOf } from '../../lib/ui-logic/wayBack';
import {
  cachesOf,
  canHeadFor,
  codesWith,
  lastRecordedAt,
  nextCode,
  walkPace,
  walkProgress,
  withoutMissingCaches,
  type WalkOutcome,
  type WalkState,
} from '../../lib/walk/walk';
import { useNow } from '../../useBrowserState';
import { useCompass } from '../../useCompass';
import { useFollow } from '../../useFollow';
import type { GeolocationState } from '../../useGeolocation';
import { useWakeLock } from '../../useWakeLock';
import { Icon } from '../Icon';
import MapView from '../Map';
import { walkBackground, walkContent } from '../Map/content';
import type { MapFrame, MapPosition } from '../Map/types';
import { useMapLabels } from '../Map/useMapLabels';
import { MapControls } from '../MainView/MapControls';
import { useToast } from '../Toast/ToastProvider';
import { buttonClasses } from '../ui/classes';
import { TargetCard } from './TargetCard';
import { useWalkGuide } from './useWalkGuide';
import { WalkDaylight } from './WalkDaylight';
import { WalkStats } from './WalkStats';
import { WalkSummary } from './WalkSummary';

interface WalkViewProps {
  walk: WalkState;
  caches: readonly Geocache[];
  settings: TrailSettings;
  /** Routed distances, where known; empty with walking routes off. */
  walkingDistances: WalkingDistances;
  location: GeolocationState;
  startLocation: () => void;
  showOtherCaches: boolean;
  onToggleOtherCaches: () => void;
  onRecord: (code: string, outcome: WalkOutcome) => void;
  onUndo: () => void;
  onReverse: () => void;
  /** Makes a cache the next one; what it returns takes that back. */
  onHeadFor: (code: string) => () => void;
  onReopenSkipped: () => void;
  onEnd: () => void;
}

const TICK_MS = 5_000;

/** The guided walk: the map, the next cache with a compass, logging, live numbers, and the summary at the end. */
export function WalkView(props: WalkViewProps) {
  const { caches, settings, location } = props;
  // A re-import can drop open caches of the walk; it goes on with the next one still imported.
  const walk = useMemo(
    () =>
      withoutMissingCaches(
        props.walk,
        new Set(caches.map((cache) => cache.code)),
      ),
    [props.walk, caches],
  );
  const { t } = useI18n();
  const labels = useMapLabels();
  const toast = useToast();
  const [finishedEarly, setFinishedEarly] = useState(false);
  const openCode = nextCode(walk);
  const targetCode = finishedEarly ? undefined : openCode;
  const done = targetCode === undefined;
  const canResume = done && openCode !== undefined;

  useWakeLock(!done);
  const compass = useCompass(!done);
  const now = useNow(TICK_MS, !done);
  const { following, locate, stopFollowing } = useFollow({
    location,
    start: props.startLocation,
    initiallyFollowing: true,
  });

  const byCode = useMemo(
    () => new Map(caches.map((cache) => [cache.code, cache])),
    [caches],
  );
  const walkCaches = useMemo(
    () => cachesOf(walk.codes, byCode),
    [walk.codes, byCode],
  );
  // The stored walk's codes, unlike the cleaned one's, stay the same list as outcomes are recorded.
  const walkCodes = useMemo(
    () => new Set(props.walk.codes),
    [props.walk.codes],
  );
  const target = byCode.get(targetCode ?? '');
  const located = location.status === 'located' ? location : undefined;
  const position = located?.position;
  const guide = useWalkGuide({
    target,
    location,
    compassHeading: compass.heading,
  });

  const progress = walkProgress(walk);
  const nowIso = new Date(now).toISOString();
  // Over once done: reopened at home hours later, the way there was no walking time.
  const pace = walkPace(walk, done ? lastRecordedAt(walk, nowIso) : nowIso);
  const { detourFactor } = settings;
  const legMeters = useMemo(
    () => legMetersFor(props.walkingDistances, detourFactor),
    [props.walkingDistances, detourFactor],
  );
  const begun = walk.start !== undefined || walk.history.length > 0;
  // Before its first outcome, and in an older build's walk, the first cache stands for the start.
  const start = useMemo(
    () => walk.start ?? startOf(walkCaches),
    [walk.start, walkCaches],
  );
  const remainingMinutes = remainingWalkMinutes({
    position,
    remaining: walkCaches.filter(
      (cache) => !Object.hasOwn(walk.outcomes, cache.code),
    ),
    returnTo: start,
    legMeters,
    settings,
  });

  const content = useMemo(
    () =>
      walkContent({
        caches: walkCaches,
        walk,
        targetCode: targetCode ?? '',
      }),
    [walkCaches, walk, targetCode],
  );
  const background = useMemo(
    () => (props.showOtherCaches ? walkBackground(caches, walkCodes) : []),
    [props.showOtherCaches, caches, walkCodes],
  );
  const guideLine = useMemo(
    () => (position && target ? [position, target] : []),
    [position, target],
  );
  const [frame, setFrame] = useState<MapFrame>(() => ({
    id: 0,
    points: walkCaches,
  }));
  const [framedDone, setFramedDone] = useState(done);
  // The end shows the whole walk, so the map follows the walker there only once asked to.
  const [locatedAtEnd, setLocatedAtEnd] = useState(false);
  // Framed again when the walk ends, as following stops then, and when it goes on; never by a record, which would undo a view set by hand.
  if (framedDone !== done) {
    setFramedDone(done);
    setLocatedAtEnd(false);
    setFrame((current) => ({ id: current.id + 1, points: walkCaches }));
  }
  const follow = useMemo(() => {
    if (!following || !position) return [];
    if (target) return [position, target];
    return locatedAtEnd ? [position] : [];
  }, [following, position, target, locatedAtEnd]);
  const mapPosition = useMemo<MapPosition | undefined>(
    () =>
      located && {
        coordinates: located.position,
        accuracyMeters: located.accuracyMeters,
        heading:
          guide.heading.source === 'none' ? undefined : guide.heading.degrees,
      },
    [located, guide.heading],
  );

  const locateWalker = () => {
    locate();
    setLocatedAtEnd(done);
  };

  const headFor = (code: string) => {
    const cache = byCode.get(code);
    if (!cache || !canHeadFor(walk, code)) return;
    const undo = props.onHeadFor(code);
    toast.show(t('walk.headingFor', { name: cache.name }), {
      label: t('common.undo'),
      onAction: undo,
    });
  };

  return (
    <div
      data-testid="walk-view"
      className="flex min-h-0 flex-1 flex-col lg:flex-row"
    >
      <div className="relative h-[36dvh] shrink-0 max-lg:[@media(max-height:700px)]:h-[min(36dvh,13rem)] lg:h-auto lg:flex-1">
        <div className="absolute inset-0">
          <MapView
            content={content}
            background={background}
            guideLine={guideLine}
            position={mapPosition}
            frame={frame}
            follow={follow}
            coveredBottom={0}
            onSelectCache={canResume ? undefined : headFor}
            onUserPan={stopFollowing}
            labels={labels}
          />
        </div>
        <MapControls
          following={follow.length > 0}
          onLocate={locateWalker}
          showOtherCaches={props.showOtherCaches}
          onToggleOtherCaches={props.onToggleOtherCaches}
        />
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 max-lg:[@media(min-height:30rem)]:scroll-pb-36 lg:w-[28rem] lg:flex-none lg:border-l lg:border-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {t('walk.title')}
          </p>
          {!done && (
            <div className="flex gap-1">
              <button
                type="button"
                onClick={props.onReverse}
                data-testid="walk-reverse"
                aria-label={t('walk.reverse')}
                className={buttonClasses('ghost', 'px-3')}
              >
                <Icon name="reverse" />
              </button>
              <button
                type="button"
                onClick={() => setFinishedEarly(true)}
                data-testid="walk-finish"
                className={buttonClasses('secondary')}
              >
                <Icon name="flag" />
                {t('walk.finish')}
              </button>
            </div>
          )}
        </div>

        {target ? (
          <TargetCard
            target={target}
            guide={guide}
            location={location}
            now={now}
            canUndo={walk.history.length > 0}
            compassNeedsPermission={compass.needsPermission}
            onEnableCompass={compass.requestPermission}
            onRecord={props.onRecord}
            onUndo={props.onUndo}
          />
        ) : (
          <WalkSummary
            walk={walk}
            start={begun ? start : undefined}
            position={position}
            progress={progress}
            pace={pace}
            canResume={canResume}
            skippedCount={
              codesWith(walk, 'skipped').filter((code) => byCode.has(code))
                .length
            }
            canUndo={walk.history.length > 0}
            onResume={() => setFinishedEarly(false)}
            onReopenSkipped={props.onReopenSkipped}
            onUndo={props.onUndo}
            onDone={props.onEnd}
          />
        )}
        <WalkStats
          progress={progress}
          pace={pace}
          now={now}
          remainingMinutes={done ? undefined : remainingMinutes}
        />
        {target && (
          <WalkDaylight
            now={now}
            remainingMinutes={remainingMinutes}
            place={target}
          />
        )}
      </div>
    </div>
  );
}
