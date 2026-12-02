// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import ResponseToolModal from '../src/components/ResponseToolModal';
import { openToolSet } from '../src/redux-actions';
import { Tool } from '../src/types';
import { chatEntryWithTools, renderWithStore } from './test-utils';

const tool: Partial<Tool> = {
  args: { name: 'my-pod', namespace: 'my-ns' },
  content: 'pod output',
  name: 'get_pod',
  status: 'success',
};

const renderModal = (overrides: Partial<Tool> = {}) =>
  renderWithStore(<ResponseToolModal />, {
    actions: [
      ...chatEntryWithTools('entry-1', { 'tool-1': { ...tool, ...overrides } }),
      openToolSet(0, 'tool-1'),
    ],
  });

describe('ResponseToolModal', () => {
  it('renders nothing when no tool is open', () => {
    renderWithStore(<ResponseToolModal />, {
      actions: chatEntryWithTools('entry-1', { 'tool-1': tool }),
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the tool call, its status and output', () => {
    renderModal();
    expect(screen.getByText('Tool output')).toBeVisible();
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'The following output was generated when running get_pod with arguments name=my-pod, namespace=my-ns.',
    );
    expect(screen.getByText('success')).toBeVisible();
    expect(screen.getByText('pod output')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy to clipboard' })).toBeVisible();
  });

  it('describes a tool call with no arguments', () => {
    renderModal({ args: {} });
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'The following output was generated when running get_pod with no arguments.',
    );
  });

  it('shows the MCP server and UI resource when present', () => {
    renderModal({ serverName: 'my-server', uiResourceUri: 'ui://my-app' });
    expect(screen.getByText('my-server')).toBeVisible();
    expect(screen.getByText('ui://my-app')).toBeVisible();
  });

  it('shows the structured content as JSON', () => {
    renderModal({ structuredContent: { pods: 2 } });
    expect(screen.getByText('Structured content')).toBeVisible();
    expect(screen.getByText(/"pods": 2/)).toBeVisible();
  });

  it('says when a finished tool call returned no output', () => {
    renderModal({ content: '', status: 'error' });
    expect(screen.getByText('error')).toBeVisible();
    expect(screen.getByText('No output returned')).toBeVisible();
  });

  it('shows a pending status while the tool call is running', () => {
    renderModal({ content: '', status: undefined });
    expect(screen.getByText('pending')).toBeVisible();
    expect(screen.queryByText('No output returned')).not.toBeInTheDocument();
  });

  it('describes a rejected tool call without showing a status or output', () => {
    renderModal({ isDenied: true, structuredContent: { pods: 2 } });
    expect(screen.getByText('Tool call rejected')).toBeVisible();
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'The tool get_pod was requested with arguments name=my-pod, namespace=my-ns but was rejected.',
    );
    expect(screen.queryByText('Status')).not.toBeInTheDocument();
    expect(screen.queryByText('pod output')).not.toBeInTheDocument();
    expect(screen.queryByText('Structured content')).not.toBeInTheDocument();
  });

  it('describes a rejected tool call with no arguments', () => {
    renderModal({ args: {}, isDenied: true });
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'The tool get_pod was requested with no arguments but was rejected.',
    );
  });

  it('closes when the close button is clicked', () => {
    const { store } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getState().plugins.ols.get('openTool').toJS()).toEqual({
      chatEntryIndex: null,
      id: null,
    });
  });
});
