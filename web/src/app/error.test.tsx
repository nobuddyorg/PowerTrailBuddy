// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from './components/fixtures.test-support';
import CrashScreen from './error';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CrashScreen', () => {
  it.each([
    ['de', 'Etwas ist schiefgelaufen', /ist noch da/, 'Neu laden'],
    ['en', 'Something went wrong', /is still there/, 'Reload'],
  ])(
    'says in %s that what was saved is still there, and reloads',
    (language, title, message, reload) => {
      localStorage.setItem('lang', language);
      const location = { reload: vi.fn() };
      vi.stubGlobal('location', location);
      renderWithI18n(<CrashScreen />);

      expect(screen.getByRole('main')).toContainElement(
        screen.getByRole('alert'),
      );
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
      expect(location.reload).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: reload }));
      expect(location.reload).toHaveBeenCalledOnce();
    },
  );
});
