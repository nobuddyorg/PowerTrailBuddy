// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useHeldDuringWalk } from './useHeldDuringWalk';

function renderHeld(value: string, walkKey = '') {
  return renderHook(
    (props: { value: string; walkKey: string }) =>
      useHeldDuringWalk(props.value, props.walkKey),
    { initialProps: { value, walkKey } },
  );
}

describe('useHeldDuringWalk', () => {
  it('follows the value while there is no walk', () => {
    const { result, rerender } = renderHeld('none found');
    rerender({ value: 'one found', walkKey: '' });
    expect(result.current).toBe('one found');
  });

  it('holds it from the start of a walk to its end, then catches up', () => {
    const { result, rerender } = renderHeld('none found');
    rerender({ value: 'one found', walkKey: '09:00' });
    rerender({ value: 'two found', walkKey: '09:00' });
    rerender({ value: 'three found', walkKey: '09:00' });
    expect(result.current).toBe('one found');
    rerender({ value: 'three found', walkKey: '' });
    expect(result.current).toBe('three found');
  });

  it('takes the value anew for another walk, and holds that', () => {
    const { result, rerender } = renderHeld('none found', '09:00');
    rerender({ value: 'one found', walkKey: '14:00' });
    rerender({ value: 'two found', walkKey: '14:00' });
    expect(result.current).toBe('one found');
  });
});
