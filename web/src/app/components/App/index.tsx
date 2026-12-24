'use client';

import { useEffect, useMemo, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { maxWalkMinutes, type TimeBudget } from '../../lib/ui-logic/trailSort';
import { useAppState, type AppState } from '../../useAppState';
import { useGeolocation } from '../../useGeolocation';
import { useHeldDuringWalk } from '../../useHeldDuringWalk';
import { useInstallPrompt } from '../../useInstallPrompt';
import { useTrails } from '../../useTrails';
import { useWalkingDistances } from '../../useWalkingDistances';
import { CacheMarksProvider } from '../CacheDetails/marks';
import { DataDialog } from '../DataDialog';
import { EmptyState } from '../EmptyState';
import { Header } from '../Header';
import { ImportStatus } from '../ImportStatus';
import { MainView } from '../MainView';
import { ErrorNotice } from '../Notice';
import { SettingsDialog } from '../SettingsDialog';
import { SharedImportDialog } from '../SharedImportDialog';
import { ToastProvider } from '../Toast/ToastProvider';
import { WalkView } from '../WalkView';

type OpenDialog = 'none' | 'settings' | 'data';

function Loading() {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className="flex flex-1 items-center justify-center gap-3 text-muted-foreground"
    >
      <span
        aria-hidden="true"
        className="h-6 w-6 rounded-full border-2 border-primary border-t-transparent motion-safe:animate-spin"
      />
      {t('common.loading')}
    </div>
  );
}

function Shell() {
  const app: AppState = useAppState();
  const { location, start } = useGeolocation();
  const { canInstall, install } = useInstallPrompt();
  const [dialog, setDialog] = useState<OpenDialog>('none');
  // For this visit only: the time the user has today says nothing about tomorrow's.
  const [timeBudget, setTimeBudget] = useState<TimeBudget>('any');
  // The caches stay until the store is empty: no route is asked for them meanwhile.
  const [clearing, setClearing] = useState(false);
  const close = () => setDialog('none');
  // Ignored caches leave the trails the same way found ones do.
  const excluded = useMemo(
    () => new Set([...app.locallyFound, ...app.ignored]),
    [app.locallyFound, app.ignored],
  );
  const walking = app.walk !== undefined;
  // A find on a walk changes no trail on screen: searching them all again for it would only block the walk.
  const heldExcluded = useHeldDuringWalk(excluded, app.walk?.startedAt ?? '');
  const {
    walkingDistances,
    check,
    clear: clearWalkingDistances,
  } = useWalkingDistances({
    caches: app.caches,
    settings: app.settings,
    locallyFound: heldExcluded,
    maxWalkMinutes: maxWalkMinutes(timeBudget),
    enabled: app.preferences.walkingRoutes,
    paused: walking || clearing,
  });
  const { trails, pending } = useTrails({
    caches: app.caches,
    settings: app.settings,
    locallyFound: heldExcluded,
    walkingDistances,
    maxWalkMinutes: maxWalkMinutes(timeBudget),
  });

  // A walk, started here or resumed after a reload, needs the position.
  useEffect(() => {
    if (walking) start();
  }, [walking, start]);

  const ignored = useMemo(() => {
    const names = new Map(app.caches.map((cache) => [cache.code, cache.name]));
    return [...app.ignored].map((code) => ({
      code,
      name: names.get(code) ?? '',
    }));
  }, [app.caches, app.ignored]);

  const importAndClose = (files: File[]) => {
    close();
    void app.importFiles(files);
  };

  const clearEverything = async () => {
    close();
    // Before the store empties, so no answer in flight writes a routed pair back into it.
    clearWalkingDistances();
    setClearing(true);
    await app.clearData();
    setClearing(false);
  };

  const screen = () => {
    if (!app.ready) return <Loading />;
    if (app.walk) {
      return (
        <WalkView
          key={app.walk.startedAt}
          walk={app.walk}
          caches={app.caches}
          settings={app.settings}
          walkingDistances={walkingDistances}
          location={location}
          startLocation={start}
          showOtherCaches={app.preferences.showOtherCaches}
          onToggleOtherCaches={() =>
            app.setPreferences({
              showOtherCaches: !app.preferences.showOtherCaches,
            })
          }
          onRecord={app.recordOutcome}
          onUndo={app.undoOutcome}
          onReverse={app.reverseWalk}
          onHeadFor={app.headForCache}
          onReopenSkipped={app.reopenSkipped}
          onEnd={app.endWalk}
        />
      );
    }
    if (app.caches.length === 0) {
      return (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <EmptyState
            importing={app.importing}
            onImport={importAndClose}
            onTrySample={() => void app.importSample()}
          />
        </div>
      );
    }
    return (
      <MainView
        // Other caches start the view afresh, or the map would stay where the ones before were.
        key={`${app.importInfo?.at} ${app.importInfo?.removedAt}`}
        app={app}
        trails={trails}
        pending={pending}
        routeCheck={check}
        walkingDistances={walkingDistances}
        timeBudget={timeBudget}
        onTimeBudgetChange={setTimeBudget}
        location={location}
        startLocation={start}
        onOpenSettings={() => setDialog('settings')}
      />
    );
  };

  return (
    <CacheMarksProvider marks={app}>
      <div
        data-testid="home"
        className="flex h-[100dvh] flex-col overflow-hidden"
      >
        <Header
          walking={walking}
          onOpenData={() => setDialog('data')}
          onOpenSettings={() => setDialog('settings')}
        />
        {app.error && (
          <ErrorNotice error={app.error} onDismiss={app.dismissError} />
        )}
        <ImportStatus
          // The first screen's own button says that an import runs.
          showProgress={app.importing && (walking || app.caches.length > 0)}
          summary={app.lastImport}
          onDismiss={app.dismissImport}
        />
        <main
          id="main-content"
          className="relative flex min-h-0 flex-1 flex-col"
        >
          {screen()}
        </main>
        {dialog === 'settings' && (
          <SettingsDialog
            settings={app.settings}
            locallyFoundCount={app.locallyFound.size}
            ignored={ignored}
            onApply={app.applySettings}
            onResetLocallyFound={app.resetLocallyFound}
            onUnignore={app.unignore}
            walkingRoutes={app.preferences.walkingRoutes}
            onWalkingRoutesChange={(walkingRoutes) =>
              app.setPreferences({ walkingRoutes })
            }
            canInstall={canInstall}
            onInstall={install}
            onClose={close}
          />
        )}
        {app.pendingShare.length > 0 && (
          <SharedImportDialog
            files={app.pendingShare}
            onImport={() => void app.acceptShare()}
            onCancel={app.declineShare}
          />
        )}
        {dialog === 'data' && (
          <DataDialog
            caches={app.caches}
            trailCount={trails.length}
            locallyFoundCount={app.locallyFound.size}
            ignoredCount={app.ignored.size}
            importInfo={app.importInfo}
            importing={app.importing}
            onImport={importAndClose}
            onRemoveQuery={(source) => {
              close();
              void app.removeQuery(source);
            }}
            onClear={() => void clearEverything()}
            onClose={close}
          />
        )}
      </div>
    </CacheMarksProvider>
  );
}

/** The whole app: state from the hooks, one screen at a time, and the dialogs over it. */
export function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}
