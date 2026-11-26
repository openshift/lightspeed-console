// @vitest-environment jsdom
import { useUserPreference } from '@openshift-console/dynamic-plugin-sdk';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useIsDarkTheme } from '../src/hooks/useIsDarkTheme';
import { renderHook } from './test-utils';

// The hook reads window.matchMedia when the module loads, and jsdom doesn't implement it, so this
// runs before the imports above
const darkSchemeQuery = vi.hoisted(() => {
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const query = {
    addEventListener: (_: string, listener: (e: { matches: boolean }) => void) =>
      listeners.add(listener),
    listeners,
    matches: false,
    removeEventListener: (_: string, listener: (e: { matches: boolean }) => void) =>
      listeners.delete(listener),
    setMatches: (matches: boolean) => {
      query.matches = matches;
      listeners.forEach((listener) => {
        listener({ matches });
      });
    },
  };
  window.matchMedia = ((media: string) =>
    media === '(prefers-color-scheme: dark)'
      ? query
      : undefined) as unknown as typeof window.matchMedia;
  return query;
});

const renderWithTheme = (theme: string | undefined, systemPrefersDark = false) => {
  darkSchemeQuery.matches = systemPrefersDark;
  vi.mocked(useUserPreference).mockReturnValue([theme, vi.fn(), true]);
  return renderHook(() => useIsDarkTheme());
};

describe('useIsDarkTheme', () => {
  afterEach(() => {
    darkSchemeQuery.matches = false;
  });

  it('reads the synced console.theme preference', () => {
    renderWithTheme('dark');
    expect(useUserPreference).toHaveBeenCalledWith('console.theme', undefined, true);
  });

  [
    ['dark', false, true],
    ['light', true, false],
    ['systemDefault', true, true],
    ['systemDefault', false, false],
    [undefined, true, true],
    [undefined, false, false],
    ['unknown', true, false],
  ].forEach(([theme, systemPrefersDark, expected]) => {
    it(`returns ${expected} for theme ${theme} when the OS prefers ${systemPrefersDark ? 'dark' : 'light'}`, () => {
      const { result } = renderWithTheme(theme as string, systemPrefersDark as boolean);
      expect(result.current).toEqual([expected]);
    });
  });

  it('follows changes to the OS color scheme', () => {
    const { result } = renderWithTheme('systemDefault');
    expect(result.current).toEqual([false]);
    act(() => darkSchemeQuery.setMatches(true));
    expect(result.current).toEqual([true]);
    act(() => darkSchemeQuery.setMatches(false));
    expect(result.current).toEqual([false]);
  });

  it('stops listening for OS color scheme changes when unmounted', () => {
    const { unmount } = renderWithTheme('systemDefault');
    expect(darkSchemeQuery.listeners.size).toBe(1);
    unmount();
    expect(darkSchemeQuery.listeners.size).toBe(0);
  });
});
