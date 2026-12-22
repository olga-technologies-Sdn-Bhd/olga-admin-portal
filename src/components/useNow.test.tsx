import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useNow } from './ui';

afterEach(() => vi.useRealTimers());

it('updates time-based statuses without remounting and releases its timer', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T10:00:00Z'));
  const { result, unmount } = renderHook(() => useNow());
  const due = Date.parse('2026-12-22T10:00:15Z');
  expect(result.current > due).toBe(false);
  act(() => { vi.advanceTimersByTime(30_000); });
  expect(result.current > due).toBe(true);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
