// @vitest-environment jsdom
import { useUserPreference } from '@openshift-console/dynamic-plugin-sdk';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useFirstTimeUser } from '../src/hooks/useFirstTimeUser';
import { renderHook } from './test-utils';

const mockPreference = (hasClosedChat: boolean, isLoaded: boolean) => {
  const setHasClosedChat = vi.fn();
  vi.mocked(useUserPreference).mockReturnValue([hasClosedChat, setHasClosedChat, isLoaded]);
  return setHasClosedChat;
};

describe('useFirstTimeUser', () => {
  it('reads the synced lightspeed.hasClosedChat preference', () => {
    mockPreference(false, true);
    renderHook(() => useFirstTimeUser());
    expect(useUserPreference).toHaveBeenCalledWith('lightspeed.hasClosedChat', false, true);
  });

  [
    [false, true, true],
    [true, true, false],
    [false, false, false],
  ].forEach(([hasClosedChat, isLoaded, expected]) => {
    it(`returns isFirstTimeUser=${expected} when hasClosedChat=${hasClosedChat} and isLoaded=${isLoaded}`, () => {
      mockPreference(hasClosedChat, isLoaded);
      const { result } = renderHook(() => useFirstTimeUser());
      expect(result.current[0]).toBe(expected);
      expect(result.current[2]).toBe(isLoaded);
    });
  });

  it('saves the preference when the user is marked as experienced', () => {
    const setHasClosedChat = mockPreference(false, true);
    const { result } = renderHook(() => useFirstTimeUser());
    act(() => result.current[1]());
    expect(setHasClosedChat).toHaveBeenCalledWith(true);
  });
});
