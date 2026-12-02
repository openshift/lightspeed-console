// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ResponseTools from '../src/components/ResponseTools';
import { Tool } from '../src/types';
import { chatEntryWithTools, renderWithStore } from './test-utils';

vi.mock('../src/components/MCPApp', () => ({
  default: ({ toolID }: { toolID: string }) => <div data-test="mcp-app">{toolID}</div>,
}));

vi.mock('../src/components/OlsToolUIs', () => ({
  default: () => <div data-test="ols-tool-uis" />,
}));

const tool = (name: string, overrides: Partial<Tool> = {}): Partial<Tool> => ({
  args: {},
  content: 'output',
  name,
  status: 'success',
  ...overrides,
});

const renderTools = (tools: Record<string, Partial<Tool>>) =>
  renderWithStore(<ResponseTools entryIndex={0} />, {
    actions: chatEntryWithTools('entry-1', tools),
  });

describe('ResponseTools', () => {
  it('shows a label for each completed tool call', () => {
    renderTools({
      approved: tool('approved_tool', { isApproved: true, isUserApproval: true }),
      denied: tool('denied_tool', { isDenied: true, isUserApproval: true }),
      pending: tool('pending_tool', { isUserApproval: true }),
      regular: tool('regular_tool'),
    });
    expect(screen.getByText('approved_tool')).toBeVisible();
    expect(screen.getByText('denied_tool')).toBeVisible();
    expect(screen.getByText('regular_tool')).toBeVisible();
    expect(screen.queryByText('pending_tool')).not.toBeInTheDocument();
  });

  [
    ['regular', {}, ['pf-m-outline']],
    // Grey is PatternFly's default label color, so it has no modifier class
    ['denied', { isDenied: true }, ['pf-m-filled']],
    ['failed', { status: 'error' }, ['pf-m-outline', 'pf-m-red']],
    ['truncated', { status: 'truncated' }, ['pf-m-outline', 'pf-m-yellow']],
    ['MCP app', { uiResourceUri: 'ui://app' }, ['pf-m-outline', 'pf-m-blue']],
  ].forEach(([description, overrides, classes]) => {
    it(`styles the label for a ${description} tool call`, () => {
      renderTools({ 'tool-1': tool('my_tool', overrides as Partial<Tool>) });
      const label = screen.getByText('my_tool').closest('.pf-v5-c-label, .pf-v6-c-label');
      expect(
        label.className
          .split(' ')
          .filter((c) => c.startsWith('pf-m-'))
          .sort(),
      ).toEqual([...(classes as string[]), 'pf-m-clickable'].sort());
    });
  });

  it('opens the tool details when a label is clicked', () => {
    const { store } = renderTools({ 'tool-1': tool('my_tool') });
    fireEvent.click(screen.getByRole('button', { name: /my_tool/ }));
    expect(store.getState().plugins.ols.get('openTool').toJS()).toEqual({
      chatEntryIndex: 0,
      id: 'tool-1',
    });
  });

  it('renders an MCP app for each tool call with a UI resource', () => {
    renderTools({
      'tool-1': tool('app_tool', { uiResourceUri: 'ui://app' }),
      'tool-2': tool('regular_tool'),
    });
    const apps = screen.getAllByTestId('mcp-app');
    expect(apps).toHaveLength(1);
    expect(apps[0]).toHaveTextContent('tool-1');
    expect(screen.getByTestId('ols-tool-uis')).toBeInTheDocument();
  });
});
