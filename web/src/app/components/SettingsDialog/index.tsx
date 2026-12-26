'use client';

import { useId, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import type { CacheType } from '../../lib/geocache/types';
import {
  DEFAULT_TRAIL_SETTINGS,
  type TrailSettings,
} from '../../lib/trails/types';
import { LEGAL_NOTICE_URL } from '../../lib/navigation/links';
import {
  PRESET_NAMES,
  withPreset,
  type PresetName,
} from '../../lib/ui-logic/presets';
import { cacheTypeLabel, type Translate } from '../labels';
import { Modal } from '../Modal';
import { buttonClasses, CHIP_CLASSES } from '../ui/classes';
import { AppSettings } from './AppSettings';
import {
  CACHE_TYPES,
  draftErrors,
  draftPreset,
  draftSettings,
  NUMERIC_FIELDS,
  toDraft,
  type Draft,
  type DraftErrors,
  type FieldSpec,
  type NumericField,
} from './fields';
import { IgnoredCaches, type IgnoredCache } from './IgnoredCaches';
import { LocallyFound } from './LocallyFound';
import { NumberField } from './NumberField';
import { WalkingRoutes } from './WalkingRoutes';

function fieldLabel(t: Translate, name: NumericField): string {
  switch (name) {
    case 'maxDifficulty':
      return t('settings.field.maxDifficulty');
    case 'maxTerrain':
      return t('settings.field.maxTerrain');
    case 'maxGapMeters':
      return t('settings.field.maxGapMeters');
    case 'minCaches':
      return t('settings.field.minCaches');
    case 'maxWalkKilometers':
      return t('settings.field.maxWalkKilometers');
    case 'maxReturnMeters':
      return t('settings.field.maxReturnMeters');
    case 'walkingSpeedKmh':
      return t('settings.field.walkingSpeedKmh');
    case 'minutesPerCache':
      return t('settings.field.minutesPerCache');
    case 'detourFactor':
      return t('settings.field.detourFactor');
  }
}

function presetLabel(t: Translate, preset: PresetName): string {
  switch (preset) {
    case 'standard':
      return t('settings.preset.standard');
    case 'classic':
      return t('settings.preset.classic');
    case 'relaxed':
      return t('settings.preset.relaxed');
  }
}

function errorText(
  t: Translate,
  { spec, error }: { spec: FieldSpec; error: DraftErrors[NumericField] },
): string {
  if (error === 'range')
    return t('settings.error.range', { min: spec.min, max: spec.max });
  if (error === 'step' && spec.step === 1) return t('settings.error.whole');
  if (error === 'step') return t('settings.error.step', { step: spec.step });
  return t('settings.error.number');
}

// Each field brings its own 4 px at the end, and the last one's trailing space is taken back.
const FIELD_GRID_CLASSES = 'grid gap-3 sm:-mb-2 sm:grid-cols-2 sm:gap-y-1';

const TRAIL_FIELDS: readonly NumericField[] = [
  'maxGapMeters',
  'minCaches',
  'maxWalkKilometers',
  'maxReturnMeters',
  'maxDifficulty',
  'maxTerrain',
];

interface SettingsDialogProps {
  settings: TrailSettings;
  locallyFoundCount: number;
  ignored: readonly IgnoredCache[];
  onApply: (settings: TrailSettings) => void;
  onResetLocallyFound: () => void;
  onUnignore: (code: string) => void;
  /** Opted in to the routing server; changes at once, unlike the draft above. */
  walkingRoutes: boolean;
  onWalkingRoutesChange: (walkingRoutes: boolean) => void;
  /** The browser's install offer, kept by the app since it comes only once. */
  canInstall: boolean;
  onInstall: () => void;
  onClose: () => void;
}

/** Edits a draft of the trail settings; nothing changes until Apply, and Apply waits for valid values. */
export function SettingsDialog({
  settings,
  locallyFoundCount,
  ignored,
  onApply,
  onResetLocallyFound,
  onUnignore,
  walkingRoutes,
  onWalkingRoutesChange,
  canInstall,
  onInstall,
  onClose,
}: SettingsDialogProps) {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings, locale));
  const errors = draftErrors(draft);
  const valid = Object.keys(errors).length === 0;
  const typesErrorId = useId();
  const loopsHelpId = useId();
  const preset = draftPreset(draft);

  const toggleType = (type: CacheType, checked: boolean) =>
    setDraft((current) => ({
      ...current,
      cacheTypes: checked
        ? [...current.cacheTypes, type]
        : current.cacheTypes.filter((entry) => entry !== type),
    }));

  const setValue = (name: NumericField, value: string) =>
    setDraft((current) => ({
      ...current,
      values: { ...current.values, [name]: value },
    }));

  const choosePreset = (name: PresetName) => {
    const chosen = withPreset(DEFAULT_TRAIL_SETTINGS, name);
    const formatted = toDraft(chosen, locale).values;
    setDraft((current) => ({
      ...current,
      values: {
        ...current.values,
        maxGapMeters: formatted.maxGapMeters,
        minCaches: formatted.minCaches,
      },
    }));
  };

  const field = (spec: FieldSpec) => (
    <NumberField
      key={spec.name}
      spec={spec}
      label={fieldLabel(t, spec.name)}
      value={draft.values[spec.name]}
      error={
        errors[spec.name]
          ? errorText(t, { spec, error: errors[spec.name] })
          : ''
      }
      onChange={(value) => setValue(spec.name, value)}
    />
  );

  return (
    <Modal
      title={t('settings.title')}
      onClose={onClose}
      layout="page"
      testId="settings-dialog"
    >
      <form
        noValidate
        className="space-y-5 lg:flex lg:gap-6 lg:space-y-0"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          onApply(draftSettings(draft));
          onClose();
        }}
      >
        <div className="space-y-5 low-desktop:space-y-3 lg:flex-2 lg:space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">
              {t('settings.preset.label')}
            </legend>
            <div className="space-y-2 lg:flex lg:items-center lg:gap-3 lg:space-y-0">
              <div className="flex flex-wrap gap-2 lg:shrink-0">
                {PRESET_NAMES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={preset === name}
                    data-testid={`preset-${name}`}
                    onClick={() => choosePreset(name)}
                    className={CHIP_CLASSES}
                  >
                    {presetLabel(t, name)}
                  </button>
                ))}
              </div>
              <p
                data-testid="preset-hint"
                className="text-xs text-muted-foreground"
              >
                {preset === 'custom'
                  ? t('settings.preset.customHint', {
                      name: t('settings.preset.custom'),
                    })
                  : t('settings.preset.hint', { name: presetLabel(t, preset) })}
              </p>
            </div>
          </fieldset>
          <div className="space-y-5 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0">
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">
                {t('settings.trailGroup')}
              </legend>
              <div className={FIELD_GRID_CLASSES}>
                {NUMERIC_FIELDS.filter((spec) =>
                  TRAIL_FIELDS.includes(spec.name),
                ).map(field)}
              </div>
              <div className="space-y-3 sm:mt-3 lg:space-y-1">
                <label className="flex min-h-11 items-center gap-2 text-sm low-desktop:min-h-9">
                  <input
                    type="checkbox"
                    data-testid="setting-loopsOnly"
                    checked={draft.loopsOnly}
                    aria-describedby={loopsHelpId}
                    onChange={(event) => {
                      const loopsOnly = event.currentTarget.checked;
                      setDraft((current) => ({ ...current, loopsOnly }));
                    }}
                    className="h-5 w-5 accent-[var(--primary)]"
                  />
                  {t('settings.loops.toggle')}
                </label>
                <p id={loopsHelpId} className="text-xs text-muted-foreground">
                  {t('settings.loops.help')}
                </p>
              </div>
            </fieldset>
            <div className="space-y-5">
              <fieldset
                aria-describedby={errors.cacheTypes ? typesErrorId : undefined}
                className="space-y-1"
              >
                <legend className="text-sm font-semibold">
                  {t('settings.cacheTypes')}
                </legend>
                <div className="grid grid-cols-2 gap-x-4 lg:gap-x-3 xl:grid-cols-3">
                  {CACHE_TYPES.map((type) => (
                    <label
                      key={type}
                      className="flex min-h-11 items-center gap-2 text-sm low-desktop:min-h-9"
                    >
                      <input
                        type="checkbox"
                        data-testid={`cache-type-${type}`}
                        checked={draft.cacheTypes.includes(type)}
                        onChange={(event) =>
                          toggleType(type, event.currentTarget.checked)
                        }
                        className="h-5 w-5 accent-[var(--primary)]"
                      />
                      {cacheTypeLabel(t, type)}
                    </label>
                  ))}
                </div>
                {errors.cacheTypes && (
                  <p id={typesErrorId} className="text-sm text-destructive">
                    {t('settings.error.cacheTypes')}
                  </p>
                )}
              </fieldset>
              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold">
                  {t('settings.walkGroup')}
                </legend>
                <div className={FIELD_GRID_CLASSES}>
                  {NUMERIC_FIELDS.filter(
                    (spec) => !TRAIL_FIELDS.includes(spec.name),
                  ).map(field)}
                </div>
              </fieldset>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setDraft(toDraft(DEFAULT_TRAIL_SETTINGS, locale))}
              data-testid="settings-reset"
              className={buttonClasses(
                'ghost',
                'mr-auto lg:ring-1 lg:ring-inset lg:ring-border',
              )}
            >
              {t('settings.resetDefaults')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={buttonClasses('secondary')}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!valid}
              data-testid="settings-apply"
              className={buttonClasses('primary')}
            >
              {t('settings.apply')}
            </button>
          </div>
        </div>
        <div className="space-y-4 border-t border-border pt-4 low-desktop:space-y-3 lg:flex-1 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <AppSettings canInstall={canInstall} onInstall={onInstall} />
          <WalkingRoutes
            enabled={walkingRoutes}
            onChange={onWalkingRoutesChange}
          />
          <LocallyFound
            count={locallyFoundCount}
            onReset={onResetLocallyFound}
          />
          <IgnoredCaches caches={ignored} onUnignore={onUnignore} />
          <p className="text-sm">
            <a
              href={LEGAL_NOTICE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="legal-link"
              className="inline-flex min-h-11 items-center underline low-desktop:min-h-9"
            >
              {t('settings.legal')}
            </a>
          </p>
        </div>
      </form>
    </Modal>
  );
}
