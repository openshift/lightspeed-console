// @vitest-environment jsdom
import { consoleFetchJSON } from '@openshift-console/dynamic-plugin-sdk';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthStatus, getRequestInitWithAuthHeader, useAuth } from '../src/hooks/useAuth';
import { renderHook } from './test-utils';

const mockPost = vi.mocked(consoleFetchJSON.post);

// Never settles, so the hook stays in its initial state
const pending = new Promise<never>(() => {});

const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), {
    response: { status },
  });

describe('getRequestInitWithAuthHeader', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('adds a bearer token header when OLS_API_BEARER_TOKEN is set', () => {
    vi.stubEnv('OLS_API_BEARER_TOKEN', 'my-token');
    expect(getRequestInitWithAuthHeader()).toEqual({
      headers: { Authorization: 'Bearer my-token' },
    });
  });

  it('adds no headers when OLS_API_BEARER_TOKEN is not set', () => {
    vi.stubEnv('OLS_API_BEARER_TOKEN', '');
    expect(getRequestInitWithAuthHeader()).toEqual({});
  });
});

describe('useAuth', () => {
  afterEach(() => {
    mockPost.mockReset();
  });

  it('is loading until the authorization request completes', () => {
    mockPost.mockReturnValue(pending);
    const { result } = renderHook(() => useAuth());
    expect(result.current).toEqual([AuthStatus.AuthorizedLoading]);
  });

  it('checks authorization once, through the console proxy', () => {
    mockPost.mockReturnValue(pending);
    const { rerender } = renderHook(() => useAuth());
    rerender();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(
      '/api/proxy/plugin/lightspeed-console-plugin/ols/authorized',
      {},
      expect.any(Object),
    );
  });

  it('is authorized when the request succeeds', async () => {
    mockPost.mockResolvedValue({ username: 'user' });
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current).toEqual([AuthStatus.Authorized]));
  });

  [
    [401, AuthStatus.NotAuthenticated],
    [403, AuthStatus.NotAuthorized],
    [500, AuthStatus.AuthorizedError],
  ].forEach(([status, expected]) => {
    it(`returns ${expected} when the request fails with HTTP ${status}`, async () => {
      mockPost.mockRejectedValue(httpError(status as number));
      const { result } = renderHook(() => useAuth());
      await waitFor(() => expect(result.current).toEqual([expected]));
    });
  });

  it('returns AuthorizedError when the request fails without a response', async () => {
    mockPost.mockRejectedValue(new Error('Network error'));
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current).toEqual([AuthStatus.AuthorizedError]));
  });
});
