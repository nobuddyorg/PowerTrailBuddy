'use client';

import { buttonClasses } from './components/ui/classes';
import { useI18n } from './i18n/useI18n';

/** Next's error boundary around the page: what a failed render shows instead of Next's own English-only screen. */
export default function CrashScreen() {
  const { t } = useI18n();
  return (
    <main
      data-testid="crash-screen"
      className="mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <div role="alert" className="space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight">
          {t('crash.title')}
        </h1>
        <p className="text-muted-foreground">{t('crash.message')}</p>
      </div>
      <button
        type="button"
        data-testid="crash-reload"
        onClick={() => window.location.reload()}
        className={buttonClasses('primary')}
      >
        {t('crash.reload')}
      </button>
    </main>
  );
}
