// @vitest-environment jsdom
import { consoleFetchJSON } from '@openshift-console/dynamic-plugin-sdk';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReadinessAlert from '../src/components/ReadinessAlert';
import { advanceTimers } from './test-utils';

const POLL_INTERVAL = 10000;
const TITLE = 'Waiting for OpenShift Lightspeed service';

const mockFetch = vi.mocked(consoleFetchJSON);

describe('ReadinessAlert', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    mockFetch.mockReset();
  });

  it('checks the readiness endpoint through the console proxy', async () => {
    mockFetch.mockResolvedValue({ ready: true });
    render(<ReadinessAlert />);
    await advanceTimers();
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/proxy/plugin/lightspeed-console-plugin/ols/readiness',
      'get',
      expect.any(Object),
      5 * 60 * 1000,
    );
  });

  it('renders nothing and stops polling when the service is ready', async () => {
    mockFetch.mockResolvedValue({ ready: true });
    const { container } = render(<ReadinessAlert />);
    await advanceTimers(POLL_INTERVAL * 3);
    expect(container).toBeEmptyDOMElement();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('warns until the service becomes ready', async () => {
    mockFetch.mockResolvedValueOnce({ ready: false }).mockResolvedValueOnce({ ready: true });
    render(<ReadinessAlert />);

    await advanceTimers();
    expect(screen.getByText(TITLE)).toBeVisible();

    await advanceTimers(POLL_INTERVAL);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it('warns and retries when the readiness request fails', async () => {
    mockFetch
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce({ ready: true });
    render(<ReadinessAlert />);

    await advanceTimers();
    expect(screen.getByText(TITLE)).toBeVisible();

    await advanceTimers(POLL_INTERVAL);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });
});
