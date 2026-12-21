// @vitest-environment jsdom
import { useOverlay } from '@openshift-console/dynamic-plugin-sdk';
import { describe, expect, it, vi } from 'vitest';

import Popover from '../src/components/Popover';
import usePopover from '../src/hooks/usePopover';
import { renderHook } from './test-utils';

vi.mock('../src/components/Popover', () => ({ default: (): null => null }));

describe('usePopover', () => {
  it('launches the popover once', () => {
    const launchOverlay = vi.fn();
    vi.mocked(useOverlay).mockReturnValue(launchOverlay);
    const { rerender, result } = renderHook(() => usePopover());
    rerender();
    expect(result.current).toBeNull();
    expect(launchOverlay).toHaveBeenCalledTimes(1);
    expect(launchOverlay).toHaveBeenCalledWith(Popover, {});
  });

  it('waits until the console provides the launcher', () => {
    const launchOverlay = vi.fn();
    vi.mocked(useOverlay).mockReturnValue(undefined);
    const { rerender } = renderHook(() => usePopover());

    vi.mocked(useOverlay).mockReturnValue(launchOverlay);
    rerender();
    rerender();
    expect(launchOverlay).toHaveBeenCalledTimes(1);
  });
});
