// @vitest-environment jsdom
import * as React from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import OlsToolUIs from '../src/components/OlsToolUIs';
import { chatHistoryPush, chatHistoryUpdateTool } from '../src/redux-actions';
import { renderWithStore, silenceRenderErrors } from './test-utils';

// The tool UI mapping depends on console extensions, which only exist inside
// the console; mock the hook and control the mapping and its resolved flag
// per test. vi.mock factories are hoisted above module-scope declarations,
// so the shared state lives in vi.hoisted().
const { toolUIMapping, mappingResolved } = vi.hoisted(() => ({
  toolUIMapping: {} as Record<string, unknown>,
  mappingResolved: { value: true },
}));
vi.mock('../src/hooks/useToolUIMapping', () => ({
  useToolUIMapping: () => [toolUIMapping, mappingResolved.value],
}));

const pushEntryWithTool = (toolID: string, tool: Record<string, unknown>) => {
  const entryID = 'entry-1';
  return [
    chatHistoryPush({
      id: entryID,
      isCancelled: false,
      isStreaming: false,
      isTruncated: false,
      who: 'ai',
    }),
    chatHistoryUpdateTool(entryID, toolID, tool),
  ];
};

const baseTool = {
  args: {},
  content: '{}',
  name: 'show_timeseries',
  status: 'success',
};

describe('OlsToolUIs', () => {
  it('renders the tool UI component when the extension resolves', () => {
    const ToolComponent = (): React.ReactElement => <div data-test="resolved-tool-ui" />;
    toolUIMapping['mcp-obs/show-timeseries'] = ToolComponent;

    renderWithStore(<OlsToolUIs entryIndex={0} />, {
      actions: pushEntryWithTool('tool-1', {
        ...baseTool,
        olsToolUiID: 'mcp-obs/show-timeseries',
      }),
    });

    expect(screen.getByTestId('resolved-tool-ui')).toBeInTheDocument();
    expect(screen.queryByText('The visualization is not available')).not.toBeInTheDocument();
  });

  it('passes the tool to its UI component', () => {
    const ToolComponent = ({ tool }: { tool: { content: string } }): React.ReactElement => (
      <div data-test="resolved-tool-ui">{tool.content}</div>
    );
    toolUIMapping['mcp-obs/show-timeseries'] = ToolComponent;

    renderWithStore(<OlsToolUIs entryIndex={0} />, {
      actions: pushEntryWithTool('tool-1', {
        ...baseTool,
        content: 'timeseries data',
        olsToolUiID: 'mcp-obs/show-timeseries',
      }),
    });

    expect(screen.getByTestId('resolved-tool-ui')).toHaveTextContent('timeseries data');
  });

  it('keeps rendering the other tool UIs when one throws', () => {
    const BrokenComponent = (): React.ReactElement => {
      throw new Error('Broken tool UI');
    };
    const ToolComponent = (): React.ReactElement => <div data-test="resolved-tool-ui" />;
    toolUIMapping.broken = BrokenComponent;
    toolUIMapping['mcp-obs/show-timeseries'] = ToolComponent;
    const { restore } = silenceRenderErrors();

    try {
      renderWithStore(<OlsToolUIs entryIndex={0} />, {
        actions: [
          ...pushEntryWithTool('tool-1', { ...baseTool, olsToolUiID: 'broken' }),
          chatHistoryUpdateTool('entry-1', 'tool-2', {
            ...baseTool,
            olsToolUiID: 'mcp-obs/show-timeseries',
          } as Parameters<typeof chatHistoryUpdateTool>[2]),
        ],
      });

      expect(screen.getByTestId('resolved-tool-ui')).toBeInTheDocument();
    } finally {
      restore();
      delete toolUIMapping.broken;
    }
  });

  it('renders the unsupported notice for a successful tool whose UI cannot resolve', () => {
    // No extension registered, e.g. a console whose monitoring plugin does
    // not ship the ols.tool-ui extension.
    delete toolUIMapping['mcp-obs/show-timeseries'];

    renderWithStore(<OlsToolUIs entryIndex={0} />, {
      actions: pushEntryWithTool('tool-1', {
        ...baseTool,
        olsToolUiID: 'mcp-obs/show-timeseries',
      }),
    });

    expect(screen.getByText('The visualization is not available')).toBeInTheDocument();
    expect(screen.queryByTestId('resolved-tool-ui')).not.toBeInTheDocument();
  });

  it('renders nothing for an errored tool whose UI resolves', () => {
    const ToolComponent = (): React.ReactElement => <div data-test="resolved-tool-ui" />;
    toolUIMapping['mcp-obs/show-timeseries'] = ToolComponent;

    renderWithStore(<OlsToolUIs entryIndex={0} />, {
      actions: pushEntryWithTool('tool-1', {
        ...baseTool,
        status: 'error',
        olsToolUiID: 'mcp-obs/show-timeseries',
      }),
    });

    expect(screen.queryByTestId('resolved-tool-ui')).not.toBeInTheDocument();
  });

  it('renders nothing for an errored tool even when the UI cannot resolve', () => {
    delete toolUIMapping['mcp-obs/show-timeseries'];

    renderWithStore(<OlsToolUIs entryIndex={0} />, {
      actions: pushEntryWithTool('tool-1', {
        ...baseTool,
        status: 'error',
        olsToolUiID: 'mcp-obs/show-timeseries',
      }),
    });

    expect(screen.queryByText('The visualization is not available')).not.toBeInTheDocument();
  });

  it('renders nothing while tool UI extensions have not resolved yet', () => {
    // E.g. a stored conversation reopened before the console finished
    // resolving extensions: an unmatched ID means "not yet known", not
    // "unsupported".
    delete toolUIMapping['mcp-obs/show-timeseries'];
    mappingResolved.value = false;

    renderWithStore(<OlsToolUIs entryIndex={0} />, {
      actions: pushEntryWithTool('tool-1', {
        ...baseTool,
        olsToolUiID: 'mcp-obs/show-timeseries',
      }),
    });

    expect(screen.queryByText('The visualization is not available')).not.toBeInTheDocument();
    expect(screen.queryByTestId('resolved-tool-ui')).not.toBeInTheDocument();
    mappingResolved.value = true;
  });

  it('renders nothing for tools without a tool UI ID', () => {
    renderWithStore(<OlsToolUIs entryIndex={0} />, {
      actions: pushEntryWithTool('tool-1', baseTool),
    });

    expect(screen.queryByTestId('resolved-tool-ui')).not.toBeInTheDocument();
    expect(screen.queryByText('The visualization is not available')).not.toBeInTheDocument();
  });

  it('renders nothing when the chat entry has no tools', () => {
    const { container } = renderWithStore(<OlsToolUIs entryIndex={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});
