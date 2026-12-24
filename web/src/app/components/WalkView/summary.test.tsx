// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mapStub } from '../Map/mapStub.test-support';
import { downloadFile } from '../ui/download';
import {
  button,
  CACHES,
  figure,
  NEAR,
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

  it('comes into view from wherever the last cache was scrolled to, once', () => {
    const scrolledTo: Element[] = [];
    const scrollIntoView = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(function (this: Element) {
        scrolledTo.push(this);
      });
    const { rerenderWith } = renderWalk({ walk: DONE });
    expect(scrolledTo).toHaveLength(1);
    expect(scrolledTo[0]).toContainElement(
      screen.getByRole('heading', { name: 'Walk complete!' }),
    );
    expect(scrolledTo[0]).toContainElement(
      screen.getByTestId('walk-summary-text'),
    );
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    rerenderWith({ location: NEAR });
    expect(scrolledTo).toHaveLength(1);
    scrollIntoView.mockRestore();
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

  it('shares the summary where the device can, and takes the last outcome back', () => {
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

describe('leaving the summary', () => {
  const FOUND = walkWith([['GCWALK1', 'found', '2026-06-01T10:10:00Z']]);
  const SKIPPED = walkWith([['GCWALK1', 'skipped', '2026-06-01T10:10:00Z']]);
  const leave = () => fireEvent.click(button('Back to trails'));
  const confirmation = () => screen.queryByRole('alertdialog');

  it('asks first while the field notes are not exported, and stays on Cancel', () => {
    const { props } = renderWalk({ walk: FOUND });
    fireEvent.click(button('Finish'));
    leave();
    expect(confirmation()).toHaveAccessibleName(
      'End the walk without field notes?',
    );
    expect(props.onEnd).not.toHaveBeenCalled();
    fireEvent.click(button('Cancel'));
    expect(confirmation()).not.toBeInTheDocument();
    expect(screen.getByTestId('walk-summary')).toBeInTheDocument();
    expect(props.onEnd).not.toHaveBeenCalled();
  });

  it('ends the walk without them once that is confirmed', () => {
    const { props } = renderWalk({ walk: FOUND });
    fireEvent.click(button('Finish'));
    leave();
    fireEvent.click(button('End anyway'));
    expect(props.onEnd).toHaveBeenCalledTimes(1);
  });

  it('ends the walk at once after the export, or with nothing to export', () => {
    const exported = renderWalk({ walk: FOUND });
    fireEvent.click(button('Finish'));
    fireEvent.click(button('Export field notes'));
    leave();
    expect(exported.props.onEnd).toHaveBeenCalledTimes(1);
    exported.unmount();

    const { props } = renderWalk({ walk: SKIPPED });
    fireEvent.click(button('Finish'));
    leave();
    expect(props.onEnd).toHaveBeenCalledTimes(1);
  });

  it('asks again once the walk went on after an export', () => {
    const { props } = renderWalk({ walk: FOUND });
    fireEvent.click(button('Finish'));
    fireEvent.click(button('Export field notes'));
    fireEvent.click(button('Resume walk'));
    fireEvent.click(button('Finish'));
    leave();
    expect(confirmation()).toBeInTheDocument();
    expect(props.onEnd).not.toHaveBeenCalled();
  });
});
