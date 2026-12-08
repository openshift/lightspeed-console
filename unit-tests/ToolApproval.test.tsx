// @vitest-environment jsdom
import { consoleFetchJSON } from '@openshift-console/dynamic-plugin-sdk';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ToolApproval from '../src/components/ToolApproval';
import { Tool } from '../src/types';
import { chatEntryWithTools, renderWithStore } from './test-utils';

const mockPost = vi.mocked(consoleFetchJSON.post);

const tool: Tool = {
  approvalID: 'approval-1',
  args: { name: 'my-pod', namespaces: ['ns-1', 'ns-2'] },
  content: '',
  description: 'Deletes a pod',
  isUserApproval: true,
  name: 'delete_pod',
  status: undefined,
};

const renderApproval = () => {
  const result = renderWithStore(
    <ToolApproval chatEntryID="entry-1" tool={tool} toolID="tool-1" />,
    {
      actions: chatEntryWithTools('entry-1', { 'tool-1': tool }),
    },
  );
  const getTool = () =>
    result.store.getState().plugins.ols.getIn(['chatHistory', 0, 'tools', 'tool-1']);
  return { ...result, getTool };
};

describe('ToolApproval', () => {
  afterEach(() => {
    mockPost.mockReset();
  });

  it('asks the user to review the tool call', () => {
    renderApproval();
    expect(screen.getByText('Review required')).toBeVisible();
    expect(screen.getByText('Deletes a pod')).toBeVisible();
  });

  it('shows the tool name and arguments in the details', () => {
    renderApproval();
    fireEvent.click(screen.getByRole('button', { name: 'View action details' }));
    expect(screen.getByText('delete_pod')).toBeVisible();
    expect(screen.getByText(/name: my-pod/)).toHaveTextContent(
      'name: my-pod namespaces: ["ns-1","ns-2"]',
    );
  });

  [
    ['Approve', true, { isApproved: true }],
    ['Reject', false, { isDenied: true }],
  ].forEach(([button, approved, expected]) => {
    it(`sends the decision and updates the tool when ${button} is clicked`, async () => {
      mockPost.mockResolvedValue({});
      const { getTool } = renderApproval();
      fireEvent.click(screen.getByRole('button', { name: button as string }));

      expect(mockPost).toHaveBeenCalledWith(
        '/api/proxy/plugin/lightspeed-console-plugin/ols/v1/tool-approvals/decision',
        // oxlint-disable-next-line eslint-js/camelcase
        { approval_id: 'approval-1', approved },
        expect.any(Object),
        5 * 60 * 1000,
      );
      await waitFor(() => expect(getTool().toJS()).toMatchObject(expected as object));
    });
  });

  [
    ['Approve', 'Approval failed: Approval expired', { json: { description: 'Approval expired' } }],
    ['Reject', 'Denial failed: Network error', new Error('Network error')],
  ].forEach(([button, expectedContent, error]) => {
    it(`marks the tool as failed when the ${button} request fails`, async () => {
      mockPost.mockRejectedValue(error);
      const { getTool } = renderApproval();
      fireEvent.click(screen.getByRole('button', { name: button as string }));

      await waitFor(() =>
        expect(getTool().toJS()).toMatchObject({ content: expectedContent, status: 'error' }),
      );
      expect(getTool().get('isApproved')).toBeUndefined();
      expect(getTool().get('isDenied')).toBeUndefined();
    });
  });
});
