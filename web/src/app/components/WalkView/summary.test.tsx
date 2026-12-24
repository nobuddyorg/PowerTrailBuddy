// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mapStub } from '../Map/mapStub.test-support';
import { downloadFile } from '../ui/download';
import {
  button,
  CACHES,
  figure,
  NOW,
  renderWalk,
  walkWith,
} from './walkView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));
vi.mock('../ui/download', () => ({ downloadFile: vi.fn() }));

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.mocked(downloadFile).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'share');
});

describe('the end of the walk', () => {
  const DONE = walkWith([
    ['GCWALK1', 'found', '2026-06-01T10:10:00Z'],
    ['GCWALK2', 'dnf', '2026-06-01T10:20:00Z'],
    ['GCWALK3', 'skipped', '2026-06-01T10:25:00Z'],
  ]);

  it('sums up a finished walk and exports its field notes', () => {
    renderWalk({ walk: DONE });
    const summary = screen.getByTestId('walk-summary');
    expect(
      within(summary).getByRole('heading', { name: 'Walk complete!' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('walk-summary-text')).toHaveTextContent(
      /^Power trail walk with PowerTrailBuddy: 1 of 3 caches found in 25\s+min \(2\.4 per hour\)\.$/,
    );
    fireEvent.click(button('Export field notes'));
    const [{ name, data, type }] = vi.mocked(downloadFile).mock.calls[0];
    expect(name).toBe('geocache_visits.txt');
    expect(type).toBe('text/plain;charset=utf-16le');
    const text = new TextDecoder('utf-16le').decode(data as Uint8Array);
    expect(text).toContain('GCWALK1,2026-06-01T10:10Z,Found it');
    expect(text).not.toContain('GCWALK3');
    expect(screen.getByTestId('toast')).toHaveTextContent('Field notes saved');
    expect(screen.getByRole('link', { name: 'Upload drafts' })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(screen.queryByTestId('walk-target')).not.toBeInTheDocument();
    expect(mapStub.props?.follow).toEqual([]);
  });

  it('ends the time at the last cache logged, however much later it is opened again', () => {
    vi.setSystemTime(new Date('2026-06-01T15:30:00Z'));
    renderWalk({ walk: DONE });
    expect(screen.getByTestId('walk-summary-text')).toHaveTextContent(
      /found in 25\s+min \(2\.4 per hour\)\.$/,
    );
    expect(figure('Time')).toHaveTextContent(/^25\s+min$/);
  });

  it('claims no time to go once the walk is over, finished early too', () => {
    renderWalk();
    expect(screen.getByText('To go')).toBeInTheDocument();
    fireEvent.click(button('Finish'));
    expect(screen.queryByText('To go')).not.toBeInTheDocument();
  });

  it('counts the time up to now again once a walk finished early is resumed', () => {
    renderWalk({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    fireEvent.click(button('Finish'));
    expect(figure('Time')).toHaveTextContent(/^10\s+min$/);
    fireEvent.click(button('Resume walk'));
    expect(figure('Time')).toHaveTextContent(/^30\s+min$/);
  });

  it('writes the log text typed in the summary on every exported line', () => {
    renderWalk({ walk: DONE });
    fireEvent.change(
      screen.getByLabelText('Log text for every cache (optional)'),
      {
        target: { value: 'TFTC' },
      },
    );
    fireEvent.click(button('Export field notes'));
    const [{ data }] = vi.mocked(downloadFile).mock.calls[0];
    const lines = new TextDecoder('utf-16le')
      .decode(data as Uint8Array)
      .trim()
      .split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.endsWith(',"TFTC"'))).toBe(true);
  });

  it('shares the summary where the device can, and ends the walk', () => {
    const share = vi.fn(() =>
      Promise.reject(new DOMException('dismissed', 'AbortError')),
    );
    Object.defineProperty(navigator, 'share', {
      value: share,
      configurable: true,
    });
    const { props } = renderWalk({ walk: DONE });
    fireEvent.click(button('Share'));
    expect(share).toHaveBeenCalledWith({
      title: 'PowerTrailBuddy',
      text: expect.stringContaining('1 of 3 caches found') as string,
    });
    fireEvent.click(button('Undo'));
    expect(props.onUndo).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Back to trails'));
    expect(props.onEnd).toHaveBeenCalledTimes(1);
  });

  it('offers no share without the share sheet, and no export with nothing to log', () => {
    renderWalk({
      walk: walkWith(
        CACHES.map(({ code }) => [code, 'skipped', '2026-06-01T10:05:00Z']),
      ),
    });
    expect(
      screen.queryByRole('button', { name: 'Share' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Export field notes' }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('walk-summary-text')).toHaveTextContent(
      /0 of 3 caches found in 5\s+min\.$/,
    );
  });

  it('can be finished early and taken up again', () => {
    renderWalk({
      walk: walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]),
    });
    fireEvent.click(button('Finish'));
    expect(
      screen.getByRole('heading', { name: 'Walk finished early' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Undo' }),
    ).not.toBeInTheDocument();
    fireEvent.click(button('Resume walk'));
    expect(
      screen.getByRole('heading', { name: 'Row stop 2' }),
    ).toBeInTheDocument();
  });
});
