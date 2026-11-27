// @vitest-environment jsdom
import { consoleFetch } from '@openshift-console/dynamic-plugin-sdk';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useLocation } from 'react-router-dom-v5-compat';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import Prompt from '../src/components/Prompt';
import { useLocationContext } from '../src/hooks/useLocationContext';
import {
  attachmentSet,
  OLSAction,
  setAutoSubmit,
  setConversationID,
  setHidePrompt,
  setIsTroubleshooting,
  setQuery,
} from '../src/redux-actions';
import { click, renderWithStore } from './test-utils';

vi.mock('react-router-dom-v5-compat', () => ({ useLocation: vi.fn() }));
vi.mock('../src/hooks/useLocationContext', () => ({ useLocationContext: vi.fn() }));

const QUERY_ENDPOINT = '/api/proxy/plugin/lightspeed-console-plugin/ols/v1/streaming_query';

const mockFetch = vi.mocked(consoleFetch);

// A streaming query response whose server-sent events are sent by the test
const createStream = () => {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start: (c) => {
      controller = c;
    },
  });
  const encoder = new TextEncoder();
  const sendRaw = (text: string) =>
    act(async () => {
      controller.enqueue(encoder.encode(text));
    });
  return {
    end: () =>
      act(async () => {
        controller.close();
      }),
    response: { body, ok: true } as unknown as Response,
    send: (event: string, data: unknown) => sendRaw(`data: ${JSON.stringify({ data, event })}\n\n`),
    sendRaw,
  };
};

const renderPrompt = (actions: OLSAction[] = []) => {
  const scrollIntoView = vi.fn();
  const result = renderWithStore(<Prompt isCompact={false} scrollIntoView={scrollIntoView} />, {
    actions,
  });
  const getState = () => result.store.getState().plugins.ols;
  const chatHistory = () => getState().get('chatHistory').toJS();
  const lastEntry = () => chatHistory().at(-1);
  return { ...result, chatHistory, getState, lastEntry, scrollIntoView };
};

const typePrompt = (text: string) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });

const submitPrompt = (text: string) => {
  typePrompt(text);
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

const requestBody = () => JSON.parse(mockFetch.mock.calls.at(-1)[1].body as string);

const attachment = attachmentSet(
  AttachmentTypes.YAML,
  'Pod',
  'my-pod',
  undefined,
  'my-ns',
  'kind: Pod\nedited: true',
  'kind: Pod',
);

describe('Prompt', () => {
  let stream: ReturnType<typeof createStream>;

  beforeEach(() => {
    stream = createStream();
    mockFetch.mockResolvedValue(stream.response);
    vi.mocked(useLocation).mockReturnValue({ pathname: '/', search: '' } as ReturnType<
      typeof useLocation
    >);
    vi.mocked(useLocationContext).mockReturnValue([undefined, undefined, undefined]);
  });

  afterEach(() => {
    mockFetch.mockReset();
  });

  describe('prompt input', () => {
    it('is focused when the chat opens', () => {
      renderPrompt();
      expect(screen.getByRole('textbox')).toHaveFocus();
    });

    it('stores what the user types', () => {
      const { getState } = renderPrompt();
      typePrompt('How do I scale a deployment?');
      expect(getState().get('query')).toBe('How do I scale a deployment?');
    });

    it('cannot be sent when empty', () => {
      renderPrompt([setQuery('   ')]);
      expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    });

    it('shows the attachments, which can be removed', () => {
      const { getState } = renderPrompt([attachment]);
      expect(screen.getByText('my-pod')).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: /close/i }));
      expect(getState().get('attachments').size).toBe(0);
      expect(screen.queryByText('my-pod')).not.toBeInTheDocument();
    });
  });

  describe('mode', () => {
    it('defaults to ask mode', () => {
      renderPrompt();
      expect(screen.getByTestId('ols-plugin__mode-toggle')).toHaveTextContent('Ask');
      expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Ask a question...');
    });

    it('switches to troubleshooting mode', async () => {
      const { getState } = renderPrompt();
      await click(screen.getByTestId('ols-plugin__mode-toggle'));
      await click(screen.getByRole('option', { name: /Troubleshooting/ }));

      expect(getState().get('isTroubleshooting')).toBe(true);
      expect(screen.getByTestId('ols-plugin__mode-toggle')).toHaveTextContent('Troubleshooting');
      expect(screen.getByRole('textbox')).toHaveAttribute(
        'placeholder',
        "Describe the issue you're troubleshooting...",
      );
    });
  });

  describe('submitting', () => {
    it('adds the prompt and a streaming response to the chat history', () => {
      const { chatHistory, getState, scrollIntoView } = renderPrompt([attachment]);
      submitPrompt('Why is my pod failing?');

      expect(chatHistory()).toEqual([
        {
          attachments: {
            [`${AttachmentTypes.YAML}_Pod_my-pod_NO-OWNER`]: expect.not.objectContaining({
              originalValue: expect.anything(),
            }),
          },
          hidden: false,
          text: 'Why is my pod failing?',
          who: 'user',
        },
        {
          id: expect.stringMatching(/^ChatEntry_/),
          isCancelled: false,
          isStreaming: true,
          isTruncated: false,
          references: [],
          text: '',
          tools: {},
          who: 'ai',
        },
      ]);
      expect(scrollIntoView).toHaveBeenCalled();
      expect(getState().get('query')).toBe('');
      expect(getState().get('attachments').size).toBe(0);
      expect(screen.getByRole('textbox')).toHaveFocus();
    });

    it('sends the prompt, attachments and conversation ID to the streaming query endpoint', () => {
      renderPrompt([attachment, setConversationID('conversation-1')]);
      submitPrompt('Why is my pod failing?');

      expect(mockFetch).toHaveBeenCalledWith(QUERY_ENDPOINT, {
        body: expect.any(String),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        signal: expect.any(AbortSignal),
      });
      expect(requestBody()).toEqual({
        attachments: [
          {
            // eslint-disable-next-line camelcase
            attachment_type: 'api object',
            content: 'kind: Pod\nedited: true',
            // eslint-disable-next-line camelcase
            content_type: 'application/yaml',
          },
        ],
        // eslint-disable-next-line camelcase
        conversation_id: 'conversation-1',
        // eslint-disable-next-line camelcase
        media_type: 'application/json',
        mode: 'ask',
        query: 'Why is my pod failing?',
      });
    });

    it('sends the troubleshooting mode', () => {
      renderPrompt([setIsTroubleshooting(true)]);
      submitPrompt('Why is my pod failing?');
      expect(requestBody().mode).toBe('troubleshooting');
    });

    it('adds the current page to the query', () => {
      vi.mocked(useLocationContext).mockReturnValue(['Pod', 'my-pod', 'my-ns']);
      renderPrompt();
      submitPrompt('Why is this failing?');
      expect(requestBody().query).toBe(
        'Context: The user is viewing the details of Pod "my-pod" in namespace "my-ns" in the OpenShift web console.\n\nWhy is this failing?',
      );
    });

    it('hides the prompt from the chat history when requested, then resets the request', () => {
      const { chatHistory, getState } = renderPrompt([setHidePrompt(true)]);
      submitPrompt('Explain this page');
      expect(chatHistory()[0].hidden).toBe(true);
      expect(getState().get('hidePrompt')).toBe(false);
    });

    it('submits automatically when requested, then resets the request', async () => {
      const { chatHistory, getState } = renderPrompt([
        setQuery('Explain this page'),
        setAutoSubmit(true),
      ]);
      await waitFor(() => expect(chatHistory()).toHaveLength(2));
      expect(chatHistory()[0].text).toBe('Explain this page');
      expect(getState().get('autoSubmit')).toBe(false);
    });
  });
  describe('streaming the response', () => {
    const renderAndSubmit = (actions: OLSAction[] = []) => {
      const result = renderPrompt(actions);
      submitPrompt('Why is my pod failing?');
      return result;
    };

    it('stores the conversation ID', async () => {
      const { getState } = renderAndSubmit();
      // eslint-disable-next-line camelcase
      await stream.send('start', { conversation_id: 'conversation-1' });
      expect(getState().get('conversationID')).toBe('conversation-1');
    });

    it('shows the response text as it streams', async () => {
      const { lastEntry } = renderAndSubmit();
      await stream.send('token', { token: 'Your pod ' });
      await stream.send('token', { token: 'is out of memory.' });
      await waitFor(() => expect(lastEntry().text).toBe('Your pod is out of memory.'));
      expect(lastEntry().isStreaming).toBe(true);
    });

    it('finishes the response, with its references and whether it was truncated', async () => {
      const { lastEntry } = renderAndSubmit();
      await stream.send('token', { token: 'Done' });
      // eslint-disable-next-line camelcase
      const references = [{ doc_title: 'Pods', doc_url: 'https://docs.example/pods' }];
      // eslint-disable-next-line camelcase
      await stream.send('end', { referenced_documents: references, truncated: true });

      expect(lastEntry()).toMatchObject({
        isStreaming: false,
        isTruncated: true,
        references,
        text: 'Done',
      });
    });

    it('handles events split across chunks', async () => {
      const { lastEntry } = renderAndSubmit();
      const line = `data: ${JSON.stringify({ data: { token: 'Hello' }, event: 'token' })}\n`;
      await stream.sendRaw(line.slice(0, 20));
      await stream.sendRaw(line.slice(20));
      await stream.send('end', {});
      expect(lastEntry().text).toBe('Hello');
    });

    it('stores tool calls and their results', async () => {
      const { lastEntry } = renderAndSubmit();
      await stream.send('tool_call', { args: { name: 'my-pod' }, id: 'tool-1', name: 'get_pod' });
      /* eslint-disable camelcase */
      await stream.send('tool_result', {
        content: 'pod output',
        id: 'tool-1',
        server_name: 'my-server',
        status: 'success',
        structured_content: { pods: 1 },
        tool_meta: { olsUi: { id: 'pod-ui' }, ui: { resourceUri: 'ui://pods' } },
      });
      /* eslint-enable camelcase */

      expect(lastEntry().tools).toEqual({
        'tool-1': {
          args: { name: 'my-pod' },
          content: 'pod output',
          isUserApproval: false,
          name: 'get_pod',
          olsToolUiID: 'pod-ui',
          serverName: 'my-server',
          status: 'success',
          structuredContent: { pods: 1 },
          uiResourceUri: 'ui://pods',
        },
      });
    });

    it('links approval requests to their tool call by tool name and arguments', async () => {
      const { lastEntry } = renderAndSubmit();
      await stream.send('tool_call', { args: { name: 'pod-1' }, id: 'tool-1', name: 'delete_pod' });
      await stream.send('tool_call', { args: { name: 'pod-2' }, id: 'tool-2', name: 'delete_pod' });
      /* eslint-disable camelcase */
      await stream.send('approval_required', {
        approval_id: 'approval-1',
        tool_args: { name: 'pod-2' },
        tool_description: 'Deletes a pod',
        tool_name: 'delete_pod',
      });
      await stream.send('approval_required', {
        approval_id: 'approval-2',
        tool_args: { name: 'unknown' },
        tool_name: 'delete_pod',
      });
      /* eslint-enable camelcase */

      expect(lastEntry().tools['tool-1'].isUserApproval).toBeUndefined();
      expect(lastEntry().tools['tool-2']).toEqual({
        approvalID: 'approval-1',
        args: { name: 'pod-2' },
        description: 'Deletes a pod',
        isUserApproval: true,
        name: 'delete_pod',
      });
      expect(Object.keys(lastEntry().tools)).toEqual(['tool-1', 'tool-2']);
    });

    it('shows when the chat history is being compressed', async () => {
      const { lastEntry } = renderAndSubmit();
      await stream.send('history_compression_start', {});
      expect(lastEntry().historyCompression).toEqual({ status: 'compressing' });

      // eslint-disable-next-line camelcase
      await stream.send('history_compression_end', { duration_ms: 1500 });
      expect(lastEntry().historyCompression).toEqual({ durationMs: 1500, status: 'done' });
    });

    it('ignores an invalid history compression duration', async () => {
      const { lastEntry } = renderAndSubmit();
      // eslint-disable-next-line camelcase
      await stream.send('history_compression_end', { duration_ms: 'soon' });
      expect(lastEntry().historyCompression).toEqual({ durationMs: undefined, status: 'done' });
    });

    it('shows an error event as the response error', async () => {
      const { lastEntry } = renderAndSubmit();
      await stream.send('token', { token: 'Partial answer' });
      await stream.send('error', { cause: 'Model unavailable', response: 'Server error' });

      expect(lastEntry()).toMatchObject({ isStreaming: false, text: 'Partial answer' });
      expect(lastEntry().error).toEqual({ message: 'Server error', moreInfo: 'Model unavailable' });
    });

    it('logs unrecognized events and lines that are not JSON', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { lastEntry } = renderAndSubmit();
      await stream.send('unknown_event', { value: 1 });
      await stream.sendRaw('data: not JSON\n');
      await stream.send('token', { token: 'Still streaming' });
      await stream.send('end', {});

      expect(consoleWarn).toHaveBeenCalledWith(
        'Unrecognized event in response stream:',
        expect.stringContaining('unknown_event'),
      );
      expect(consoleError).toHaveBeenCalledWith(
        'Failed to parse JSON string "not JSON"',
        expect.any(Error),
      );
      expect(lastEntry().text).toBe('Still streaming');
      consoleError.mockRestore();
      consoleWarn.mockRestore();
    });

    it('shows an error when the request fails', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      } as Response);
      const { lastEntry } = renderAndSubmit();
      await waitFor(() => expect(lastEntry().isStreaming).toBe(false));
      expect(lastEntry().error.message).toContain('Internal Server Error');
      expect(lastEntry().isTruncated).toBe(false);
    });

    it('shows an error when the request cannot be sent', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));
      const { lastEntry, scrollIntoView } = renderAndSubmit();
      await waitFor(() => expect(lastEntry().isStreaming).toBe(false));
      expect(lastEntry().error.message).toContain('Network error');
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
    });

    it('does not show an error when the request is aborted', async () => {
      mockFetch.mockRejectedValue(new DOMException('Aborted', 'AbortError'));
      const { lastEntry, scrollIntoView } = renderAndSubmit();
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
      expect(lastEntry().error).toBeUndefined();
    });

    it('stops the response when the user clicks Stop', async () => {
      const { lastEntry } = renderAndSubmit();
      await stream.send('token', { token: 'Partial' });
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }));

      expect(lastEntry()).toMatchObject({ isCancelled: true, isStreaming: false });
      expect((mockFetch.mock.calls[0][1].signal as AbortSignal).aborted).toBe(true);
      expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    });
  });
});
