// @vitest-environment jsdom
import { act, fireEvent, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from './components/Toast/ToastProvider';
import { I18nProvider } from './i18n/I18nProvider';
import { useFollow } from './useFollow';
import type { GeolocationState } from './useGeolocation';

const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nProvider>
    <ToastProvider>{children}</ToastProvider>
  </I18nProvider>
);

function renderFollow(location: GeolocationState, initiallyFollowing = false) {
  const start = vi.fn();
  const view = renderHook(
    (props: { location: GeolocationState }) =>
      useFollow({ ...props, start, initiallyFollowing }),
    { wrapper, initialProps: { location } },
  );
  return { start, ...view };
}

const LOCATED: GeolocationState = {
  status: 'located',
  position: { latitude: 47.5, longitude: 9.5 },
  accuracyMeters: 8,
  gpsHeading: null,
  speed: null,
  fixedAt: 0,
};

beforeEach(() => localStorage.setItem('lang', 'en'));

describe('useFollow', () => {
  it('starts the position and follows it on locate, until the user pans', () => {
    const { result, start } = renderFollow({ status: 'idle' });
    expect(result.current.following).toBe(false);
    act(() => result.current.locate());
    expect(start).toHaveBeenCalledTimes(1);
    expect(result.current.following).toBe(true);
    act(() => result.current.stopFollowing());
    expect(result.current.following).toBe(false);
  });

  it('can start out following, as a walk does', () => {
    const { result } = renderFollow({ status: 'waiting' }, true);
    expect(result.current.following).toBe(true);
  });

  it.each([
    ['denied', /Location access is blocked/],
    ['unavailable', 'Your position is not available right now.'],
  ] as const)(
    'explains a position that turns out %s after one locate, and asks again on the next',
    (status, message) => {
      const { result, start, rerender } = renderFollow({ status: 'idle' });
      act(() => result.current.locate());
      rerender({ location: { status: 'waiting' } });
      expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
      rerender({ location: { status } });
      expect(screen.getByTestId('toast')).toHaveTextContent(message);

      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      act(() => result.current.locate());
      expect(start).toHaveBeenCalledTimes(2);
      // A browser without geolocation answers with the same status at once.
      rerender({ location: { status } });
      expect(screen.getByTestId('toast')).toHaveTextContent(message);
    },
  );

  it('says nothing about a refusal nobody asked about', () => {
    const { result, rerender } = renderFollow({ status: 'waiting' }, true);
    rerender({ location: { status: 'denied' } });
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();

    act(() => result.current.locate());
    rerender({ location: LOCATED });
    rerender({ location: { status: 'denied' } });
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });
});
