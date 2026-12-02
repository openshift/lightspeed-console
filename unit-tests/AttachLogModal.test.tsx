// @vitest-environment jsdom
import {
  consoleFetchText,
  K8sResourceKind,
  useK8sWatchResource,
} from '@openshift-console/dynamic-plugin-sdk';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import AttachLogModal from '../src/components/AttachLogModal';
import { advanceTimers, renderWithStore } from './test-utils';

const mockFetchText = vi.mocked(consoleFetchText);
const mockWatch = vi.mocked(useK8sWatchResource);

const PREVIEW_DEBOUNCE = 500;

const pod = (name: string, containers: string[]): K8sResourceKind => ({
  kind: 'Pod',
  metadata: { name, namespace: 'my-ns', uid: `${name}-uid` },
  spec: { containers: containers.map((c) => ({ name: c })) },
});

const deployment: K8sResourceKind = {
  kind: 'Deployment',
  metadata: { name: 'my-deploy', namespace: 'my-ns', uid: 'deploy-uid' },
  spec: { selector: { matchLabels: { app: 'my-app' } } },
};

const logURL = (podName: string, container: string, lines = 25) =>
  `/api/kubernetes/api/v1/namespaces/my-ns/pods/${podName}/log?container=${container}&tailLines=${lines}`;

type WatchResult = [unknown, boolean, { message: string } | undefined];

const notLoaded: WatchResult = [undefined, false, undefined];

// Resources without a result are still loading. The results must keep the same identity across
// renders, as they would with the real hook.
const mockWatchResults = (results: Record<string, WatchResult>) => {
  mockWatch.mockImplementation(
    (resource) => (resource ? (results[resource.kind] ?? notLoaded) : notLoaded) as WatchResult,
  );
};

// The most recent watch of the given kind
const watchedResource = (kind: string) =>
  mockWatch.mock.calls
    .map(([resource]) => resource)
    .filter((resource) => resource?.kind === kind)
    .at(-1);

const renderModal = async (resource: K8sResourceKind) => {
  const onClose = vi.fn();
  const result = renderWithStore(<AttachLogModal isOpen onClose={onClose} resource={resource} />);
  await advanceTimers(PREVIEW_DEBOUNCE);
  return { ...result, onClose };
};

describe('AttachLogModal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetchText.mockResolvedValue('log line 1\nlog line 2\n');
    mockWatchResults({});
  });

  afterEach(() => {
    vi.useRealTimers();
    mockFetchText.mockReset();
    mockWatch.mockReset();
  });

  describe('for a pod', () => {
    const myPod = pod('my-pod', ['main', 'sidecar']);

    it('does not ask for a pod', async () => {
      await renderModal(myPod);
      expect(screen.queryByText('Pod')).not.toBeInTheDocument();
    });

    it('selects the first container and previews its log', async () => {
      await renderModal(myPod);
      expect(screen.getByRole('radio', { name: /main/ })).toBeChecked();
      expect(mockFetchText).toHaveBeenCalledWith(logURL('my-pod', 'main'));
      expect(screen.getByText(/log line 1/)).toBeVisible();
    });

    it('previews the log of the selected container', async () => {
      await renderModal(myPod);
      fireEvent.click(screen.getByRole('radio', { name: /sidecar/ }));
      await advanceTimers(PREVIEW_DEBOUNCE);
      expect(mockFetchText).toHaveBeenLastCalledWith(logURL('my-pod', 'sidecar'));
    });

    it('uses a dropdown instead of radio buttons for 6 or more containers', async () => {
      await renderModal(pod('my-pod', ['c-1', 'c-2', 'c-3', 'c-4', 'c-5', 'c-6']));
      expect(screen.queryByRole('radio', { name: /c-1/ })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /c-1/ }));
      fireEvent.click(screen.getByRole('menuitem', { name: /c-4/ }));
      await advanceTimers(PREVIEW_DEBOUNCE);
      expect(screen.getByRole('button', { name: /c-4/ })).toBeVisible();
      expect(mockFetchText).toHaveBeenLastCalledWith(logURL('my-pod', 'c-4'));
    });

    it('previews the selected number of lines', async () => {
      await renderModal(myPod);
      fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
      await advanceTimers(PREVIEW_DEBOUNCE);
      expect(screen.getByText('Most recent 26 lines')).toBeVisible();
      expect(mockFetchText).toHaveBeenLastCalledWith(logURL('my-pod', 'main', 26));
    });

    it('attaches the log', async () => {
      const { onClose, store } = await renderModal(myPod);
      fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
      await advanceTimers();

      expect(store.getState().plugins.ols.get('attachments').valueSeq().toJS()).toEqual([
        expect.objectContaining({
          attachmentType: AttachmentTypes.Log,
          kind: 'Container',
          name: 'main',
          namespace: 'my-ns',
          ownerName: 'my-pod',
          value:
            "Most recent lines from the log for Container 'main', belonging to pod 'my-pod':\n\nlog line 1\nlog line 2",
        }),
      ]);
      expect(onClose).toHaveBeenCalled();
    });

    it('shows an error when the log cannot be attached', async () => {
      const { onClose, store } = await renderModal(myPod);
      mockFetchText.mockRejectedValue(new Error('Forbidden'));
      fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
      await advanceTimers();

      expect(screen.getByText('Failed to attach context')).toBeVisible();
      expect(screen.getByText('Forbidden')).toBeVisible();
      expect(store.getState().plugins.ols.get('attachments').size).toBe(0);
      expect(onClose).not.toHaveBeenCalled();
    });

    it('cannot attach an empty log', async () => {
      mockFetchText.mockResolvedValue('');
      await renderModal(myPod);
      expect(screen.getByText('No logs found')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    });

    it('shows an error when the preview fails', async () => {
      mockFetchText.mockRejectedValue(new Error('Container not running'));
      await renderModal(myPod);
      expect(screen.getByText('Failed to load logs')).toBeVisible();
      expect(screen.getByText('Container not running')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    });

    it('calls onClose when Cancel is clicked or when unmounted', async () => {
      const { onClose, unmount } = await renderModal(myPod);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount();
      expect(onClose).toHaveBeenCalledTimes(2);
    });
  });

  describe('for a resource that owns pods', () => {
    const pods = [pod('pod-1', ['main']), pod('pod-2', ['web', 'proxy'])];

    it('watches the pods matching its selector', async () => {
      await renderModal(deployment);
      expect(watchedResource('Pod')).toEqual({
        isList: true,
        kind: 'Pod',
        namespace: 'my-ns',
        selector: { matchLabels: { app: 'my-app' } },
      });
    });

    it('shows a spinner while the pods load', async () => {
      await renderModal(deployment);
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
      expect(screen.queryByText('Container')).not.toBeInTheDocument();
    });

    it('selects the first pod and its first container', async () => {
      mockWatchResults({ Pod: [pods, true, undefined] });
      await renderModal(deployment);
      expect(screen.getByRole('radio', { name: /pod-1/ })).toBeChecked();
      expect(screen.getByRole('radio', { name: /main/ })).toBeChecked();
      expect(mockFetchText).toHaveBeenLastCalledWith(logURL('pod-1', 'main'));
    });

    it('lists the containers of the selected pod, sorted by name', async () => {
      mockWatchResults({ Pod: [pods, true, undefined] });
      await renderModal(deployment);
      fireEvent.click(screen.getByRole('radio', { name: /pod-2/ }));
      await advanceTimers(PREVIEW_DEBOUNCE);

      const containers = screen.getAllByRole('radio', { name: /proxy|web/ });
      // The labels start with the stand-in resource icon's text
      expect(containers.map((radio) => radio.closest('label').textContent)).toEqual([
        'Container proxy',
        'Container web',
      ]);
      expect(screen.getByRole('radio', { name: /proxy/ })).toBeChecked();
      expect(mockFetchText).toHaveBeenLastCalledWith(logURL('pod-2', 'proxy'));
    });

    it('uses a dropdown instead of radio buttons for 6 or more pods', async () => {
      const manyPods = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => pod(`pod-${name}`, ['main']));
      mockWatchResults({ Pod: [manyPods, true, undefined] });
      await renderModal(deployment);
      expect(screen.queryByRole('radio', { name: /pod-a/ })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /pod-a/ }));
      fireEvent.click(screen.getByRole('menuitem', { name: /pod-c/ }));
      await advanceTimers(PREVIEW_DEBOUNCE);
      expect(screen.getByRole('button', { name: /pod-c/ })).toBeVisible();
      expect(mockFetchText).toHaveBeenLastCalledWith(logURL('pod-c', 'main'));
    });

    it('says when there are no pods', async () => {
      mockWatchResults({ Pod: [[], true, undefined] });
      await renderModal(deployment);
      expect(screen.getByText('No pods found for Deployment my-deploy')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    });

    it('shows an error when the pods fail to load', async () => {
      mockWatchResults({ Pod: [undefined, false, { message: 'Forbidden' }] });
      await renderModal(deployment);
      expect(screen.getByText('Failed to load pods')).toBeVisible();
      expect(screen.getByText('Forbidden')).toBeVisible();
    });
  });

  describe('pod selectors', () => {
    [
      ['Job', { matchLabels: { 'job-name': 'my-resource' } }],
      ['VirtualMachine', { matchLabels: { 'vm.kubevirt.io/name': 'my-resource' } }],
      ['VirtualMachineInstance', { matchLabels: { 'vm.kubevirt.io/name': 'my-resource' } }],
    ].forEach(([kind, selector]) => {
      it(`selects the pods for a ${kind} by label`, async () => {
        await renderModal({
          kind: kind as string,
          metadata: { name: 'my-resource', namespace: 'my-ns' },
        });
        expect(watchedResource('Pod').selector).toEqual(selector);
      });
    });

    describe('for a CronJob', () => {
      const cronJob: K8sResourceKind = {
        kind: 'CronJob',
        metadata: { name: 'my-cron', namespace: 'my-ns', uid: 'cron-uid' },
      };
      const job = (name: string, ownerUID: string) => ({
        kind: 'Job',
        metadata: { name, ownerReferences: [{ uid: ownerUID }] },
      });

      it('waits for the jobs to load before watching pods', async () => {
        await renderModal(cronJob);
        expect(watchedResource('Job')).toEqual({ isList: true, kind: 'Job', namespace: 'my-ns' });
        expect(watchedResource('Pod')).toBeUndefined();
      });

      it('selects the pods of the jobs it owns', async () => {
        mockWatchResults({
          Job: [
            [job('job-1', 'cron-uid'), job('other-job', 'other-uid'), job('job-2', 'cron-uid')],
            true,
            undefined,
          ],
        });
        await renderModal(cronJob);
        expect(watchedResource('Pod').selector).toEqual({
          matchExpressions: [{ key: 'job-name', operator: 'In', values: ['job-1', 'job-2'] }],
        });
      });

      it('selects no pods when it owns no jobs', async () => {
        mockWatchResults({ Job: [[job('other-job', 'other-uid')], true, undefined] });
        await renderModal(cronJob);
        expect(watchedResource('Pod').selector).toEqual({
          matchExpressions: [
            { key: 'job-name', operator: 'Exists' },
            { key: 'job-name', operator: 'DoesNotExist' },
          ],
        });
      });

      it('shows an error when the jobs fail to load', async () => {
        mockWatchResults({ Job: [undefined, false, { message: 'Jobs forbidden' }] });
        await renderModal(cronJob);
        expect(screen.getByText('Failed to load jobs')).toBeVisible();
        expect(screen.getByText('Jobs forbidden')).toBeVisible();
      });
    });

    describe('for a HorizontalPodAutoscaler', () => {
      const hpa: K8sResourceKind = {
        kind: 'HorizontalPodAutoscaler',
        metadata: { name: 'my-hpa', namespace: 'my-ns' },
        spec: { scaleTargetRef: { kind: 'Deployment', name: 'my-deploy' } },
      };

      it('selects the pods of its scale target', async () => {
        mockWatchResults({ Deployment: [deployment, true, undefined] });
        await renderModal(hpa);
        expect(watchedResource('Deployment')).toEqual({
          isList: false,
          kind: 'Deployment',
          name: 'my-deploy',
          namespace: 'my-ns',
        });
        expect(watchedResource('Pod').selector).toEqual({ matchLabels: { app: 'my-app' } });
      });

      it('shows an error when the scale target fails to load', async () => {
        mockWatchResults({ Deployment: [undefined, false, { message: 'Not found' }] });
        await renderModal(hpa);
        expect(screen.getByText('Failed to load scale target')).toBeVisible();
        expect(screen.getByText('Not found')).toBeVisible();
        expect(screen.queryByText('Pod')).not.toBeInTheDocument();
      });
    });
  });
});
