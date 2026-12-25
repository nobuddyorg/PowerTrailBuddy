'use client';

import { useMemo, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import type { Coordinates, Geocache } from '../../lib/geocache/types';
import type { PickupInput } from '../../lib/trails/pickups';
import type { Trail } from '../../lib/trails/types';
import type { WalkingDistances } from '../../lib/trails/walkingDistances';
import { followTrail } from '../../lib/ui-logic/followTrail';
import { pickHeading } from '../../lib/ui-logic/heading';
import { SNAP_FRACTION, type SheetSnap } from '../../lib/ui-logic/sheet';
import { arrangeTrails } from '../../lib/ui-logic/trailCards';
import type { TimeBudget, TrailFilter } from '../../lib/ui-logic/trailSort';
import type { AppState } from '../../useAppState';
import { useMediaQuery } from '../../useBrowserState';
import { useCloseRequest } from '../../useCloseRequest';
import { useFollow } from '../../useFollow';
import type { GeolocationState } from '../../useGeolocation';
import type { RouteCheck } from '../../useWalkingDistances';
import { BottomSheet } from '../BottomSheet';
import MapView from '../Map';
import { overviewBackground, overviewContent } from '../Map/content';
import type { MapFrame, MapPosition } from '../Map/types';
import { useMapLabels } from '../Map/useMapLabels';
import { MapControls } from './MapControls';
import { PanelContent } from './PanelContent';
import { usePanel, viewKey } from './usePanel';
import { useTrailPlans } from './useTrailPlans';

interface MainViewProps {
  app: AppState;
  trails: readonly Trail[];
  pending: boolean;
  routeCheck: RouteCheck;
  /** Routed distances known so far; empty while walking routes are off. */
  walkingDistances: WalkingDistances;
  timeBudget: TimeBudget;
  onTimeBudgetChange: (budget: TimeBudget) => void;
  location: GeolocationState;
  startLocation: () => void;
  onOpenSettings: () => void;
}

// One object, so no render hands the map a new line to draw.
const NO_GUIDE_LINE: Coordinates[] = [];

/** The caches on the trails, else all; right after an import the trails can still hold caches that have gone. */
function framePoints(
  trails: readonly Trail[],
  caches: readonly Geocache[],
): Geocache[] {
  const imported = new Set(caches.map((cache) => cache.code));
  const trailCaches = trails
    .flatMap((trail) => trail.caches)
    .filter((cache) => imported.has(cache.code));
  return trailCaches.length > 0 ? trailCaches : [...caches];
}

/** The map with every trail and the panel beside it (wide screens) or over it (phones). */
export function MainView({
  app,
  trails,
  pending,
  routeCheck,
  walkingDistances,
  timeBudget,
  onTimeBudgetChange,
  location,
  startLocation,
  onOpenSettings,
}: MainViewProps) {
  const { t, locale } = useI18n();
  const labels = useMapLabels();
  const wide = useMediaQuery('(min-width: 1024px)');
  const panel = usePanel();
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [filters, setFilters] = useState<TrailFilter[]>([]);
  const [frame, setFrame] = useState<MapFrame>(() => ({
    id: 0,
    points: framePoints(trails, app.caches),
  }));
  const [framedTrails, setFramedTrails] = useState(
    !pending && trails.length > 0,
  );
  const { following, locate, stopFollowing } = useFollow({
    location,
    start: startLocation,
    initiallyFollowing: false,
  });

  const located = location.status === 'located' ? location : undefined;
  const position = located?.position;

  // The search for these caches can finish after the first paint; the map then frames its trails once.
  if (!framedTrails && !pending && trails.length > 0) {
    setFramedTrails(true);
    setFrame((current) => ({
      id: current.id + 1,
      points: framePoints(trails, app.caches),
    }));
  }

  const { view, openedTrail } = panel;
  const { plan, changePlan } = useTrailPlans(openedTrail.trailId);
  const opened = useMemo(
    () => followTrail(trails, openedTrail),
    [trails, openedTrail],
  );
  // The opened trail can be turned round from how the search found it; the map and the panel show that one.
  const shownTrails = useMemo(
    () =>
      opened.kind === 'open'
        ? trails.map((trail, index) =>
            index === opened.rank - 1 ? opened.trail : trail,
          )
        : trails,
    [trails, opened],
  );
  const openedId = opened.kind === 'open' ? opened.trail.id : '';
  const selectedTrailId = view.kind === 'trail' ? openedId : '';
  const focusCode = view.kind === 'cache' ? view.code : '';

  // A choice made in the full sheet, which leaves hardly any map, is framed for the half height.
  const coveredBottom = wide
    ? 0
    : Math.min(SNAP_FRACTION[snap], SNAP_FRACTION.half);

  const content = useMemo(
    () =>
      overviewContent({
        caches: app.caches,
        trails: shownTrails,
        selectedTrailId,
        focusCode,
      }),
    [app.caches, shownTrails, selectedTrailId, focusCode],
  );
  const background = useMemo(
    () =>
      app.preferences.showOtherCaches
        ? overviewBackground({
            caches: app.caches,
            trails,
            locallyFound: app.locallyFound,
            ignored: app.ignored,
          })
        : [],
    [
      app.caches,
      trails,
      app.locallyFound,
      app.ignored,
      app.preferences.showOtherCaches,
    ],
  );

  const pickupInput = useMemo<PickupInput>(
    () => ({
      caches: app.caches,
      onTrails: new Set(
        trails.flatMap((trail) => trail.caches.map((cache) => cache.code)),
      ),
      settings: app.settings,
      // Ignored caches leave the trails the same way found ones do.
      locallyFound: new Set([...app.locallyFound, ...app.ignored]),
      walkingDistances,
    }),
    [
      app.caches,
      trails,
      app.settings,
      app.locallyFound,
      app.ignored,
      walkingDistances,
    ],
  );

  const cards = useMemo(
    () =>
      arrangeTrails(trails, { sort: app.preferences.sort, filters, position }),
    [trails, app.preferences.sort, filters, position],
  );

  const mapPosition = useMemo<MapPosition | undefined>(() => {
    if (!located) return undefined;
    const heading = pickHeading({
      gpsHeading: located.gpsHeading,
      speed: located.speed,
    });
    return {
      coordinates: located.position,
      accuracyMeters: located.accuracyMeters,
      heading: heading.source === 'none' ? undefined : heading.degrees,
    };
  }, [located]);

  const follow = useMemo(
    () => (following && position ? [position] : []),
    [following, position],
  );

  const moveMap = (next: Omit<MapFrame, 'id'>) => {
    stopFollowing();
    // A view chosen before the first search is done outlasts it.
    setFramedTrails(true);
    setFrame((current) => ({ ...next, id: current.id + 1 }));
  };

  const showOnMap = (next: Omit<MapFrame, 'id'>) => {
    moveMap(next);
    if (!wide) setSnap('half');
  };

  const selectTrail = (trailId: string) => {
    const trail = trails.find((each) => each.id === trailId);
    if (!trail) return;
    const codes = trail.caches.map((cache) => cache.code);
    // The trail opened already keeps the view it was opened with, and so its plan, whatever its id is now.
    panel.open(
      trailId === openedId ? openedTrail : { kind: 'trail', trailId, codes },
    );
    showOnMap({ points: trail.caches });
  };

  const openCache = (code: string, zoom?: MapFrame['zoom']) => {
    const cache = app.caches.find((each) => each.code === code);
    if (!cache) return;
    panel.open({ kind: 'cache', code });
    showOnMap({ points: [cache], zoom });
  };

  // Back to a trail shows it whole again, after a cache of it was looked at from close by.
  const goBack = () => {
    panel.back(
      viewKey(
        view.kind === 'trail' ? { kind: 'trail', trailId: openedId } : view,
      ),
    );
    if (view.kind === 'cache' && opened.kind === 'open')
      moveMap({ points: opened.trail.caches });
  };
  useCloseRequest({
    key: view.kind === 'list' ? '' : viewKey(view),
    onClose: goBack,
  });

  // A phone's keyboard covers the lower half of the screen, where a half sheet would show the results.
  const showRoomToSearch = () => {
    if (!wide) setSnap('full');
  };

  const panelContent = (
    <PanelContent
      app={app}
      view={view}
      opened={opened}
      plan={plan}
      onPlanChange={changePlan}
      returnFocus={panel.returnFocus}
      backToList={panel.backToList}
      onBack={goBack}
      trails={shownTrails}
      cards={cards}
      pending={pending}
      routeCheck={routeCheck}
      timeBudget={timeBudget}
      onTimeBudgetChange={onTimeBudgetChange}
      pickupInput={pickupInput}
      filters={filters}
      onFiltersChange={setFilters}
      position={position}
      locationStatus={location.status}
      onNeedPosition={startLocation}
      onSearchFocus={showRoomToSearch}
      onSelectTrail={selectTrail}
      onSelectCache={(code) => openCache(code)}
      onOpenSettings={onOpenSettings}
    />
  );

  return (
    <div className="relative flex min-h-0 flex-1">
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          <MapView
            // Leaflet takes its labels once, so a change of language starts it anew.
            key={locale}
            content={content}
            background={background}
            guideLine={NO_GUIDE_LINE}
            position={mapPosition}
            frame={frame}
            follow={follow}
            coveredBottom={coveredBottom}
            onSelectTrail={selectTrail}
            onSelectCache={(code) => openCache(code, 'keep')}
            onUserPan={stopFollowing}
            labels={labels}
          />
        </div>
        <MapControls
          following={following && position !== undefined}
          onLocate={locate}
          showOtherCaches={app.preferences.showOtherCaches}
          onToggleOtherCaches={() =>
            app.setPreferences({
              showOtherCaches: !app.preferences.showOtherCaches,
            })
          }
        />
      </div>
      {wide ? (
        <aside
          aria-label={t('panel.label')}
          data-testid="side-panel"
          className="w-[27rem] shrink-0 overflow-y-auto border-l border-border bg-background px-4 py-4"
        >
          {panelContent}
        </aside>
      ) : (
        <BottomSheet
          snap={snap}
          onSnapChange={setSnap}
          label={t('panel.label')}
        >
          {panelContent}
        </BottomSheet>
      )}
    </div>
  );
}
