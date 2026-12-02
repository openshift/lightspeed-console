// @vitest-environment jsdom
import { useResolvedExtensions } from '@openshift-console/dynamic-plugin-sdk';
import { describe, expect, it, vi } from 'vitest';

import { useToolUIMapping } from '../src/hooks/useToolUIMapping';
import { renderHook } from './test-utils';

const PodTool = (): null => null;
const LogsTool = (): null => null;

const extension = (id: string, component: () => null) => ({
  pluginID: 'my-plugin',
  pluginName: 'my-plugin',
  properties: { component, id },
  type: 'ols.tool-ui',
  uid: id,
});

describe('useToolUIMapping', () => {
  it('only requests ols.tool-ui extensions', () => {
    renderHook(() => useToolUIMapping());
    const isToolUIExtension = vi.mocked(useResolvedExtensions).mock.calls[0][0];
    expect(isToolUIExtension({ properties: {}, type: 'ols.tool-ui' })).toBe(true);
    expect(isToolUIExtension({ properties: {}, type: 'console.page/route' })).toBe(false);
  });

  it('maps each tool UI ID to its component', () => {
    vi.mocked(useResolvedExtensions).mockReturnValue([
      [extension('pod-tool', PodTool), extension('logs-tool', LogsTool)],
      true,
      [],
    ]);
    const { result } = renderHook(() => useToolUIMapping());
    expect(result.current).toEqual([{ 'logs-tool': LogsTool, 'pod-tool': PodTool }, true]);
  });

  it('returns an empty mapping while the extensions are resolving', () => {
    vi.mocked(useResolvedExtensions).mockReturnValue([[], false, []]);
    const { result } = renderHook(() => useToolUIMapping());
    expect(result.current).toEqual([{}, false]);
  });
});
