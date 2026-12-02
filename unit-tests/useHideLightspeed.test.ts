// @vitest-environment jsdom
import { useUserSettings } from '@openshift-console/dynamic-plugin-sdk';
import { describe, expect, it, vi } from 'vitest';

import { useHideLightspeed } from '../src/hooks/useHideLightspeed';
import { renderHook } from './test-utils';

describe('useHideLightspeed', () => {
  it('reads the console.hideLightspeedButton preference', () => {
    vi.mocked(useUserSettings).mockReturnValue([true, vi.fn(), true]);
    renderHook(() => useHideLightspeed());
    expect(useUserSettings).toHaveBeenCalledWith('console.hideLightspeedButton');
  });

  it('hides Lightspeed when the preference is set', () => {
    vi.mocked(useUserSettings).mockReturnValue([true, vi.fn(), true]);
    const { result } = renderHook(() => useHideLightspeed());
    expect(result.current[0]).toBe(true);
  });

  [
    ['the preference is false', false, true],
    ['the preference is not set', undefined, true],
    ['the preferences have not loaded', true, false],
  ].forEach(([description, isHidden, isLoaded]) => {
    it(`shows Lightspeed when ${description}`, () => {
      vi.mocked(useUserSettings).mockReturnValue([isHidden, vi.fn(), isLoaded as boolean]);
      const { result } = renderHook(() => useHideLightspeed());
      expect(result.current[0]).toBeFalsy();
    });
  });
});
