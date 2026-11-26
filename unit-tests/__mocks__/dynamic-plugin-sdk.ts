import * as React from 'react';
import { vi } from 'vitest';

// Stands in for the console SDK, which is only available inside the console. Tests can override
// the return value of any vi.fn() here with vi.mocked(...).
export const consoleFetchJSON = Object.assign(vi.fn(), { post: vi.fn() });

export const useK8sModels = vi.fn().mockReturnValue([{}, false]);

export const useActiveNamespace = vi.fn().mockReturnValue(['default', vi.fn()]);

export const useModal = vi.fn().mockReturnValue(vi.fn());

export const useResolvedExtensions = vi.fn().mockReturnValue([[], true]);

// Returns [value, setValue, isLoaded]
export const useUserSettings = vi.fn().mockReturnValue([undefined, vi.fn(), true]);

export const ResourceIcon = ({ kind }: { kind: string }): React.ReactElement =>
  React.createElement('span', { 'data-test': 'resource-icon' }, kind);

export const YellowExclamationTriangleIcon = (): React.ReactElement =>
  React.createElement('span', { 'data-test': 'yellow-exclamation-triangle-icon' });
