// @vitest-environment jsdom
import { consoleFetchJSON, useUserPreference } from '@openshift-console/dynamic-plugin-sdk';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MCPApp from '../src/components/MCPApp';
import { Tool } from '../src/types';
import { chatEntryWithTools, renderWithStore } from './test-utils';

const RESOURCES_ENDPOINT = '/api/proxy/plugin/lightspeed-console-plugin/ols/v1/mcp-apps/resources';
const TOOLS_ENDPOINT = '/api/proxy/plugin/lightspeed-console-plugin/ols/v1/mcp-apps/tools/call';

const mockPost = vi.mocked(consoleFetchJSON.post);

const tool: Partial<Tool> = {
  args: { namespace: 'my-ns' },
  content: 'original output',
  name: 'list_pods',
  serverName: 'my-server',
  status: 'success',
  uiResourceUri: 'ui://pods',
};

const toolResponse = { content: [{ text: 'fresh output', type: 'text' }] };

// Responds to requests for the UI resource and for tool calls
const mockServer = ({
  resource = { content: '<html lang="en"><body>App</body></html>' } as unknown,
  toolCall = () => Promise.resolve(toolResponse as unknown),
} = {}) => {
  mockPost.mockImplementation((url: string) =>
    url === RESOURCES_ENDPOINT ? Promise.resolve(resource) : toolCall(),
  );
};

const renderApp = (overrides: Partial<Tool> = {}) =>
  renderWithStore(<MCPApp entryIndex={0} toolID="tool-1" />, {
    actions: chatEntryWithTools('entry-1', { 'tool-1': { ...tool, ...overrides } }),
  });

// Renders the app, waits for its iframe and records the messages sent to the iframe
const renderLoadedApp = async (overrides: Partial<Tool> = {}) => {
  const result = renderApp(overrides);
  const iframe = (await screen.findByTitle('MCP App: list_pods')) as HTMLIFrameElement;
  const postMessage = vi.spyOn(iframe.contentWindow, 'postMessage');
  const sentMessages = () => postMessage.mock.calls.map(([message]) => message);
  // Sends a message from the app in the iframe to the host
  const receive = async (data: unknown, source: Window = iframe.contentWindow) => {
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', { data, source }));
    });
  };
  return { ...result, iframe, postMessage, receive, sentMessages };
};

describe('MCPApp', () => {
  beforeEach(() => {
    mockServer();
    vi.mocked(useUserPreference).mockReturnValue(['light', vi.fn(), true]);
  });

  afterEach(() => {
    mockPost.mockReset();
  });

  [
    ['a UI resource', { uiResourceUri: undefined }],
    ['an MCP server', { serverName: undefined }],
    ['a name', { name: undefined }],
  ].forEach(([description, overrides]) => {
    it(`renders nothing for a tool call without ${description}`, async () => {
      const { container } = renderApp(overrides as Partial<Tool>);
      // Let any UI resource request settle
      await act(async () => {});
      expect(container).toBeEmptyDOMElement();
    });
  });

  describe('loading the app', () => {
    it('fetches the UI resource from the MCP server', async () => {
      renderApp();
      expect(screen.getByText('Loading MCP App...')).toBeVisible();
      expect(mockPost).toHaveBeenCalledWith(
        RESOURCES_ENDPOINT,
        // oxlint-disable-next-line eslint-js/camelcase
        { resource_uri: 'ui://pods', server_name: 'my-server' },
        expect.any(Object),
      );
      await screen.findByTitle('MCP App: list_pods');
    });

    it('renders the app in a sandboxed iframe, with the console theme', async () => {
      const { iframe } = await renderLoadedApp();
      expect(screen.getByText('Interactive view from list_pods')).toBeVisible();
      expect(iframe).toHaveAttribute('sandbox', 'allow-scripts');
      expect(iframe).toHaveAttribute(
        'srcdoc',
        '<html lang="en" data-theme="light"><body>App</body></html>',
      );
    });

    it('uses the dark theme when the console uses it', async () => {
      vi.mocked(useUserPreference).mockReturnValue(['dark', vi.fn(), true]);
      const { iframe } = await renderLoadedApp();
      expect(iframe.getAttribute('srcdoc')).toContain('data-theme="dark"');
    });

    it('shows an error when the UI resource is empty', async () => {
      mockServer({ resource: {} });
      renderApp();
      expect(await screen.findByText('MCP App Error')).toBeVisible();
      expect(
        screen.getByText('Failed to load MCP App: Error: MCP server returned empty UI resource'),
      ).toBeVisible();
    });

    it('shows an error when the UI resource cannot be fetched', async () => {
      mockPost.mockRejectedValue(new Error('Server unavailable'));
      renderApp();
      expect(
        await screen.findByText('Failed to load MCP App: Error: Server unavailable'),
      ).toBeVisible();
    });
  });

  describe('messages from the app', () => {
    it('responds to initialize with the host context', async () => {
      const { receive, sentMessages } = await renderLoadedApp();
      await receive({ id: 1, jsonrpc: '2.0', method: 'ui/initialize' });
      expect(sentMessages()).toContainEqual({
        id: 1,
        jsonrpc: '2.0',
        result: {
          hostCapabilities: { serverTools: {} },
          hostContext: { serverName: 'my-server', theme: 'light', toolName: 'list_pods' },
          hostInfo: { name: 'lightspeed-console', version: '1.0.0' },
          protocolVersion: '2025-11-25',
        },
      });
    });

    it('sends the theme and the tool input and result once the app is initialized', async () => {
      mockServer({
        toolCall: () =>
          // oxlint-disable-next-line eslint-js/camelcase
          Promise.resolve({ ...toolResponse, is_error: true, structured_content: { pods: 2 } }),
      });
      const { postMessage, receive, sentMessages } = await renderLoadedApp();
      postMessage.mockClear();
      await receive({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });

      expect(mockPost).toHaveBeenLastCalledWith(
        TOOLS_ENDPOINT,
        // oxlint-disable-next-line eslint-js/camelcase
        { arguments: { namespace: 'my-ns' }, server_name: 'my-server', tool_name: 'list_pods' },
        expect.any(Object),
      );
      expect(sentMessages()).toEqual([
        {
          jsonrpc: '2.0',
          method: 'ui/notifications/host-context-changed',
          params: { theme: 'light' },
        },
        {
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-input',
          params: { arguments: { namespace: 'my-ns' } },
        },
        {
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-result',
          params: { ...toolResponse, isError: true, structuredContent: { pods: 2 } },
        },
      ]);
    });

    it('sends the original tool output when calling the tool again fails', async () => {
      mockServer({ toolCall: () => Promise.reject(new Error('Tool failed')) });
      const { receive, sentMessages } = await renderLoadedApp({ status: 'error' });
      await receive({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });

      expect(sentMessages().at(-1)).toEqual({
        jsonrpc: '2.0',
        method: 'ui/notifications/tool-result',
        params: { content: [{ text: 'original output', type: 'text' }], isError: true },
      });
    });

    it('calls tools for the app', async () => {
      const { receive, sentMessages } = await renderLoadedApp();
      await receive({
        id: 2,
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { arguments: { name: 'my-pod' }, name: 'get_pod' },
      });

      expect(mockPost).toHaveBeenLastCalledWith(
        TOOLS_ENDPOINT,
        // oxlint-disable-next-line eslint-js/camelcase
        { arguments: { name: 'my-pod' }, server_name: 'my-server', tool_name: 'get_pod' },
        expect.any(Object),
      );
      expect(sentMessages().at(-1)).toEqual({ id: 2, jsonrpc: '2.0', result: toolResponse });
    });

    it('wraps a tool response without content as text', async () => {
      mockServer({ toolCall: () => Promise.resolve({ pods: 2 }) });
      const { receive, sentMessages } = await renderLoadedApp();
      await receive({ id: 2, jsonrpc: '2.0', method: 'tools/call' });

      expect(sentMessages().at(-1)).toEqual({
        id: 2,
        jsonrpc: '2.0',
        result: { content: [{ text: '{"pods":2}', type: 'text' }] },
      });
    });

    it('returns an error to the app when a tool call fails', async () => {
      mockServer({ toolCall: () => Promise.reject(new Error('Tool failed')) });
      const { receive, sentMessages } = await renderLoadedApp();
      await receive({ id: 3, jsonrpc: '2.0', method: 'tools/call', params: { name: 'get_pod' } });

      expect(sentMessages().at(-1)).toEqual({
        error: { code: -32603, message: 'Error: Tool failed' },
        id: 3,
        jsonrpc: '2.0',
      });
    });

    [
      [500, '500px'],
      [10, '120px'],
      [5000, '960px'],
    ].forEach(([height, expected]) => {
      it(`resizes the iframe to ${expected} when the app asks for ${height}px`, async () => {
        const { iframe, receive } = await renderLoadedApp();
        await receive({
          jsonrpc: '2.0',
          method: 'ui/notifications/size-changed',
          params: { height },
        });
        expect(iframe).toHaveStyle({ height: expected });
      });
    });

    it('returns an error for unknown requests and ignores unknown notifications', async () => {
      const { postMessage, receive, sentMessages } = await renderLoadedApp();
      postMessage.mockClear();
      await receive({ jsonrpc: '2.0', method: 'ui/unknown-notification' });
      await receive({ id: 4, jsonrpc: '2.0', method: 'ui/unknown-request' });

      expect(sentMessages()).toEqual([
        {
          error: { code: -32601, message: 'Method not found: ui/unknown-request' },
          id: 4,
          jsonrpc: '2.0',
        },
      ]);
    });

    it('ignores messages from other windows and messages that are not JSON-RPC 2.0', async () => {
      const { postMessage, receive } = await renderLoadedApp();
      postMessage.mockClear();
      await receive({ id: 1, jsonrpc: '2.0', method: 'ui/initialize' }, window);
      await receive({ id: 1, jsonrpc: '1.0', method: 'ui/initialize' });
      await receive({ id: 1, jsonrpc: '2.0' });
      expect(postMessage).not.toHaveBeenCalled();
    });

    it('stops listening for messages when unmounted', async () => {
      const removeEventListener = vi.spyOn(window, 'removeEventListener');
      const { unmount } = await renderLoadedApp();
      unmount();
      expect(removeEventListener).toHaveBeenCalledWith('message', expect.any(Function));
      removeEventListener.mockRestore();
    });
  });

  describe('card controls', () => {
    it('expands and collapses the app', async () => {
      const { container } = await renderLoadedApp();
      fireEvent.click(screen.getByRole('button', { name: 'Expand' }));
      expect(container.firstChild).toHaveClass('ols-plugin__mcp-app--expanded');

      fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
      expect(container.firstChild).not.toHaveClass('ols-plugin__mcp-app--expanded');
    });

    it('minimizes the app to its title and restores it', async () => {
      await renderLoadedApp();
      fireEvent.click(screen.getByRole('button', { name: 'Minimize' }));
      expect(screen.queryByTitle('MCP App: list_pods')).not.toBeInTheDocument();
      expect(screen.getByText('Interactive view from list_pods')).toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
      expect(screen.getByTitle('MCP App: list_pods')).toBeInTheDocument();
    });

    it('resends the tool input and a fresh result when refreshed', async () => {
      const { postMessage, sentMessages } = await renderLoadedApp();
      postMessage.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

      await waitFor(() =>
        expect(sentMessages().map((message) => message.method)).toEqual([
          'ui/notifications/tool-input',
          'ui/notifications/tool-result',
        ]),
      );
      expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    });

    it('shows an error when refreshing fails', async () => {
      await renderLoadedApp();
      mockServer({ toolCall: () => Promise.reject(new Error('Tool failed')) });
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
      expect(await screen.findByText('Failed to refresh data: Error: Tool failed')).toBeVisible();
    });
  });
});
