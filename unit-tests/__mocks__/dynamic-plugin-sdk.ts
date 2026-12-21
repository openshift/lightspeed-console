import * as React from 'react';
import { vi } from 'vitest';

// Stands in for the console SDK, which is only available inside the console. Tests can override
// the return value of any vi.fn() here with vi.mocked(...).
export const consoleFetch = vi.fn();

export const consoleFetchJSON = Object.assign(vi.fn(), { post: vi.fn() });

export const consoleFetchText = vi.fn();

export const useK8sModels = vi.fn().mockReturnValue([{}, false]);

export const useActiveNamespace = vi.fn().mockReturnValue(['default', vi.fn()]);

// Returns [data, loaded, error]
export const useK8sWatchResource = vi.fn().mockReturnValue([undefined, false, undefined]);

export const useOverlay = vi.fn().mockReturnValue(vi.fn());

export const useResolvedExtensions = vi.fn().mockReturnValue([[], true]);

// Returns [value, setValue, isLoaded]
export const useUserPreference = vi.fn().mockReturnValue([undefined, vi.fn(), true]);

export const ResourceIcon = ({ kind }: { kind: string }): React.ReactElement =>
  React.createElement('span', { 'data-test': 'resource-icon' }, kind);
