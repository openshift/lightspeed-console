// @vitest-environment jsdom
import { useModal } from '@openshift-console/dynamic-plugin-sdk';
import { describe, expect, it, vi } from 'vitest';

import Popover from '../src/components/Popover';
import usePopover from '../src/hooks/usePopover';
import { renderHook } from './test-utils';

vi.mock('../src/components/Popover', () => ({ default: (): null => null }));

const POPOVER_ID = 'plugin__lightspeed-console-plugin__POPOVER_ID';

describe('usePopover', () => {
  it('launches the popover once', () => {
    const launchModal = vi.fn();
    vi.mocked(useModal).mockReturnValue(launchModal);
    const { rerender, result } = renderHook(() => usePopover());
    rerender();
    expect(result.current).toBeNull();
    expect(launchModal).toHaveBeenCalledTimes(1);
    expect(launchModal).toHaveBeenCalledWith(Popover, {}, POPOVER_ID);
  });

  it('waits until the console provides the launcher', () => {
    const launchModal = vi.fn();
    vi.mocked(useModal).mockReturnValue(undefined);
    const { rerender } = renderHook(() => usePopover());

    vi.mocked(useModal).mockReturnValue(launchModal);
    rerender();
    rerender();
    expect(launchModal).toHaveBeenCalledTimes(1);
  });
});
