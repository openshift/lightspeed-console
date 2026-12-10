// @vitest-environment jsdom
import {
  consoleFetch,
  consoleFetchJSON,
  useK8sWatchResource,
} from '@openshift-console/dynamic-plugin-sdk';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useLocation } from 'react-router-dom-v5-compat';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import Prompt from '../src/components/Prompt';
import { useLocationContext } from '../src/hooks/useLocationContext';
import { alertingRuleID } from '../src/validation';
import {
  addContextEvent,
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

vi.mock('../src/components/AttachEventsModal', () => ({
  default: ({ isOpen, uid }: { isOpen: boolean; uid: string }) =>
    isOpen ? <div data-test="events-modal">{uid}</div> : null,
}));

vi.mock('../src/components/AttachLogModal', () => ({
  default: ({ isOpen, resource }: { isOpen: boolean; resource: { kind: string } }) =>
    isOpen ? <div data-test="log-modal">{resource.kind}</div> : null,
}));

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
            // oxlint-disable-next-line eslint-js/camelcase
            attachment_type: 'api object',
            content: 'kind: Pod\nedited: true',
            // oxlint-disable-next-line eslint-js/camelcase
            content_type: 'application/yaml',
          },
        ],
        // oxlint-disable-next-line eslint-js/camelcase
        conversation_id: 'conversation-1',
        // oxlint-disable-next-line eslint-js/camelcase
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
      // oxlint-disable-next-line eslint-js/camelcase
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
      // oxlint-disable-next-line eslint-js/camelcase
      const references = [{ doc_title: 'Pods', doc_url: 'https://docs.example/pods' }];
      // oxlint-disable-next-line eslint-js/camelcase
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
      /* oxlint-disable eslint-js/camelcase */
      await stream.send('tool_result', {
        content: 'pod output',
        id: 'tool-1',
        server_name: 'my-server',
        status: 'success',
        structured_content: { pods: 1 },
        tool_meta: { olsUi: { id: 'pod-ui' }, ui: { resourceUri: 'ui://pods' } },
      });
      /* oxlint-enable eslint-js/camelcase */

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
      /* oxlint-disable eslint-js/camelcase */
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
      /* oxlint-enable eslint-js/camelcase */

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

      // oxlint-disable-next-line eslint-js/camelcase
      await stream.send('history_compression_end', { duration_ms: 1500 });
      expect(lastEntry().historyCompression).toEqual({ durationMs: 1500, status: 'done' });
    });

    it('ignores an invalid history compression duration', async () => {
      const { lastEntry } = renderAndSubmit();
      // oxlint-disable-next-line eslint-js/camelcase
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
  describe('attach menu', () => {
    const mockFetchJSON = vi.mocked(consoleFetchJSON);

    const pod = {
      kind: 'Pod',
      metadata: { managedFields: [{}], name: 'my-pod', namespace: 'my-ns', uid: 'pod-uid' },
      spec: { containers: [{ name: 'main' }] },
      status: { phase: 'Running' },
    };

    // Renders the prompt on the page for the given resource, which the console has loaded
    const renderOnPage = (
      [kind, name, namespace]: [string, string?, string?],
      { actions = [], resource = undefined as unknown, search = '' } = {},
    ) => {
      vi.mocked(useLocationContext).mockReturnValue([kind, name, namespace]);
      vi.mocked(useLocation).mockReturnValue({ pathname: '/', search } as ReturnType<
        typeof useLocation
      >);
      // The result must keep the same identity across renders, as it would with the real hook
      const watchResult: ReturnType<typeof useK8sWatchResource> = [resource, true, undefined];
      vi.mocked(useK8sWatchResource).mockImplementation((watched) =>
        watched ? watchResult : [undefined, false, undefined],
      );
      return renderPrompt(actions);
    };

    const openMenu = () => click(screen.getByRole('button', { name: 'Message actions' }));

    const menuItems = () => screen.getAllByRole('menuitem').map((item) => item.textContent.trim());

    const selectMenuItem = async (name: string | RegExp) => {
      await openMenu();
      await click(screen.getByRole('menuitem', { name }));
    };

    const attachments = (getState: ReturnType<typeof renderPrompt>['getState']) =>
      getState().get('attachments').valueSeq().toJS();

    afterEach(() => {
      mockFetchJSON.mockReset();
      vi.mocked(useK8sWatchResource).mockReset();
    });

    it('only offers to upload a file when not viewing a resource', async () => {
      renderOnPage([undefined]);
      await openMenu();
      expect(menuItems()).toEqual(['Upload from computer']);
      expect(screen.queryByText('Currently viewing')).not.toBeInTheDocument();
    });

    it('offers the YAML, events and logs of a workload being viewed', async () => {
      renderOnPage(['Pod', 'my-pod', 'my-ns'], { resource: pod });
      await openMenu();
      // The menu is still fading in, so check that its contents are present rather than visible
      expect(screen.getByText('Currently viewing')).toBeInTheDocument();
      expect(screen.getByTitle('Pod my-pod in namespace my-ns')).toBeInTheDocument();
      expect(menuItems()).toEqual([
        'Full YAML file',
        'Filtered YAML',
        'Events',
        'Logs',
        'Upload from computer',
      ]);
    });

    it('does not offer events or logs for resources that are not workloads', async () => {
      renderOnPage(['ConfigMap', 'my-config', 'my-ns'], {
        resource: { kind: 'ConfigMap', metadata: { name: 'my-config' } },
      });
      await openMenu();
      expect(menuItems()).toEqual(['Full YAML file', 'Filtered YAML', 'Upload from computer']);
    });

    it('attaches the full YAML without managedFields', async () => {
      const { getState } = renderOnPage(['Pod', 'my-pod', 'my-ns'], { resource: pod });
      await selectMenuItem(/Full YAML file/);
      expect(attachments(getState)).toEqual([
        {
          attachmentType: AttachmentTypes.YAML,
          id: undefined,
          kind: 'Pod',
          name: 'my-pod',
          namespace: 'my-ns',
          originalValue: undefined,
          ownerName: undefined,
          value:
            'kind: Pod\nmetadata:\n  name: my-pod\n  namespace: my-ns\n  uid: pod-uid\nspec:\n  containers:\n    - name: main\nstatus:\n  phase: Running',
        },
      ]);
    });

    it('attaches the filtered YAML with only the kind, metadata and status', async () => {
      const { getState } = renderOnPage(['Pod', 'my-pod', 'my-ns'], { resource: pod });
      await selectMenuItem(/Filtered YAML/);
      expect(attachments(getState)).toEqual([
        expect.objectContaining({
          attachmentType: AttachmentTypes.YAMLFiltered,
          value:
            'kind: Pod\nmetadata:\n  name: my-pod\n  namespace: my-ns\n  uid: pod-uid\nstatus:\n  phase: Running',
        }),
      ]);
    });

    it('disables attaching events when there are none', async () => {
      renderOnPage(['Pod', 'my-pod', 'my-ns'], { resource: pod });
      await openMenu();
      expect(screen.getByRole('menuitem', { name: 'Events' })).toBeDisabled();
    });

    it('opens the events modal', async () => {
      renderOnPage(['Pod', 'my-pod', 'my-ns'], {
        actions: [addContextEvent({ message: 'Started' })],
        resource: pod,
      });
      await selectMenuItem('Events');
      expect(screen.getByTestId('events-modal')).toHaveTextContent('pod-uid');
    });

    it('opens the logs modal', async () => {
      renderOnPage(['Pod', 'my-pod', 'my-ns'], { resource: pod });
      await selectMenuItem('Logs');
      expect(screen.getByTestId('log-modal')).toHaveTextContent('Pod');
    });

    describe('for an alert', () => {
      const alert = {
        annotations: { summary: 'Pod is crash looping' },
        // Not in alphabetical order, to check that the attachment ID sorts them
        labels: { pod: 'my-pod', alertname: 'KubePodCrashLooping', namespace: 'my-ns' },
        state: 'firing',
      };
      const otherAlert = { labels: { alertname: 'KubePodCrashLooping', pod: 'other-pod' } };
      const rules = {
        data: { groups: [{ rules: [{ alerts: [otherAlert] }, { alerts: [alert] }] }] },
      };
      const search = '?alertname=KubePodCrashLooping&namespace=my-ns&pod=my-pod';

      it('attaches the alert matching the labels in the URL', async () => {
        mockFetchJSON.mockResolvedValue(rules);
        const { getState } = renderOnPage(['Alert', 'KubePodCrashLooping', 'my-ns'], { search });
        await selectMenuItem(/Alert/);

        await waitFor(() => expect(attachments(getState)).toHaveLength(1));
        expect(mockFetchJSON).toHaveBeenCalledWith(
          '/api/prometheus/api/v1/rules?type=alert',
          'get',
          expect.any(Object),
        );
        expect(attachments(getState)[0]).toMatchObject({
          id: `${AttachmentTypes.YAML}_Alert_alertname=KubePodCrashLooping,namespace=my-ns,pod=my-pod`,
          kind: 'Alert',
          name: 'KubePodCrashLooping',
          value: expect.stringContaining('summary: Pod is crash looping'),
        });
      });

      it('fetches the alerts from Thanos for an alert on a managed cluster', async () => {
        mockFetchJSON.mockResolvedValue({ data: { groups: [] } });
        renderOnPage(['Alert', 'KubePodCrashLooping'], { search: `${search}&cluster=cluster-1` });
        await selectMenuItem(/Alert/);
        await waitFor(() =>
          expect(mockFetchJSON).toHaveBeenCalledWith(
            '/api/proxy/plugin/monitoring-console-plugin/thanos-proxy/api/v1/rules?type=alert',
            'get',
            expect.any(Object),
          ),
        );
      });

      it('shows an error when the alert is not found', async () => {
        mockFetchJSON.mockResolvedValue({
          data: { groups: [{ rules: [{ alerts: [otherAlert] }] }] },
        });
        renderOnPage(['Alert', 'KubePodCrashLooping', 'my-ns'], { search });
        await selectMenuItem(/Alert/);
        expect(await screen.findByText('Failed to find definition YAML for alert')).toBeVisible();
        expect(screen.getByText('Failed to attach')).toBeVisible();
      });

      it('shows an error when the alerts cannot be fetched', async () => {
        mockFetchJSON.mockRejectedValue('Forbidden');
        renderOnPage(['Alert', 'KubePodCrashLooping', 'my-ns'], { search });
        await selectMenuItem(/Alert/);
        expect(await screen.findByText('Error fetching alerting rules: Forbidden')).toBeVisible();
      });
    });

    describe('for a silence', () => {
      const silenceID = '0f3c1a2b-4d5e-6f70-8192-a3b4c5d6e7f8';

      it('attaches the silence, named after its matchers', async () => {
        mockFetchJSON.mockResolvedValue({
          id: silenceID,
          matchers: [
            { isEqual: true, isRegex: false, name: 'alertname', value: 'Watchdog' },
            { isEqual: false, isRegex: false, name: 'severity', value: 'info' },
            { isEqual: true, isRegex: true, name: 'namespace', value: 'openshift-.*' },
            { isEqual: false, isRegex: true, name: 'pod', value: 'test-.*' },
          ],
        });
        const { getState } = renderOnPage(['Silence', silenceID]);
        await selectMenuItem(/Silence/);

        await waitFor(() => expect(attachments(getState)).toHaveLength(1));
        expect(mockFetchJSON).toHaveBeenCalledWith(
          `/api/alertmanager/api/v2/silence/${silenceID}`,
          'get',
          expect.any(Object),
        );
        expect(attachments(getState)[0]).toMatchObject({
          kind: 'Silence',
          name: 'alertname=Watchdog, severity!=info, namespace=~openshift-.*, pod!~test-.*',
          value: expect.stringContaining(`id: ${silenceID}`),
        });
      });

      it('names a silence without matchers after its ID', async () => {
        mockFetchJSON.mockResolvedValue({ id: silenceID });
        const { getState } = renderOnPage(['Silence', silenceID]);
        await selectMenuItem(/Silence/);
        await waitFor(() => expect(attachments(getState)).toHaveLength(1));
        expect(attachments(getState)[0].name).toBe(silenceID);
      });

      it('shows an error when the silence cannot be fetched', async () => {
        mockFetchJSON.mockRejectedValue('Not found');
        renderOnPage(['Silence', silenceID]);
        await selectMenuItem(/Silence/);
        expect(await screen.findByText('Error fetching silence: Not found')).toBeVisible();
      });
    });

    describe('for an alerting rule', () => {
      const group = { file: 'rules.yaml', name: 'pods' };
      const rule = {
        duration: 600,
        name: 'KubePodCrashLooping',
        query: 'up == 0',
        type: 'alerting',
      };
      const otherRule = { ...rule, name: 'Other', type: 'alerting' };
      // Has the same ID as the alerting rule
      const recordingRule = { ...rule, type: 'recording' };
      const ruleID = alertingRuleID(group, rule);

      it('attaches the rule matching the ID in the URL', async () => {
        mockFetchJSON.mockResolvedValue({
          data: { groups: [{ ...group, rules: [recordingRule, otherRule, rule] }] },
        });
        const { getState } = renderOnPage(['AlertingRule', ruleID]);
        await selectMenuItem(/Alerting rule/);

        await waitFor(() => expect(attachments(getState)).toHaveLength(1));
        expect(attachments(getState)[0]).toMatchObject({
          kind: 'AlertingRule',
          name: 'KubePodCrashLooping',
          value: expect.stringContaining('type: alerting'),
        });
      });

      it('shows an error when the rule is not found', async () => {
        mockFetchJSON.mockResolvedValue({ data: { groups: [{ ...group, rules: [otherRule] }] } });
        renderOnPage(['AlertingRule', ruleID]);
        await selectMenuItem(/Alerting rule/);
        expect(
          await screen.findByText('Failed to find definition YAML for alerting rule'),
        ).toBeVisible();
      });
    });

    describe('for a managed cluster', () => {
      const kind = 'cluster.open-cluster-management.io~v1~ManagedCluster';
      const cluster = {
        kind: 'ManagedCluster',
        metadata: { managedFields: [{}], name: 'cluster-1' },
      };

      it('attaches the cluster and its cluster info', async () => {
        mockFetchJSON.mockResolvedValue({
          kind: 'ManagedClusterInfo',
          metadata: { managedFields: [{}], name: 'cluster-1' },
        });
        const { getState } = renderOnPage([kind, 'cluster-1'], { resource: cluster });
        await openMenu();
        expect(menuItems()).toEqual(['Attach cluster info', 'Upload from computer']);
        fireEvent.click(screen.getByRole('menuitem', { name: /Attach cluster info/ }));

        await waitFor(() => expect(attachments(getState)).toHaveLength(2));
        expect(mockFetchJSON).toHaveBeenCalledWith(
          '/api/kubernetes/apis/internal.open-cluster-management.io/v1beta1/namespaces/cluster-1/managedclusterinfos/cluster-1',
          'get',
          expect.any(Object),
        );
        expect(attachments(getState)).toEqual([
          expect.objectContaining({
            kind,
            value: 'kind: ManagedCluster\nmetadata:\n  name: cluster-1',
          }),
          expect.objectContaining({
            kind: 'ManagedClusterInfo',
            namespace: 'cluster-1',
            value: 'kind: ManagedClusterInfo\nmetadata:\n  name: cluster-1',
          }),
        ]);
      });

      it('shows an error when the cluster info cannot be fetched', async () => {
        mockFetchJSON.mockRejectedValue('Forbidden');
        renderOnPage([kind, 'cluster-1'], { resource: cluster });
        await selectMenuItem(/Attach cluster info/);
        expect(await screen.findByText('Error fetching cluster info: Forbidden')).toBeVisible();
      });
    });

    describe('uploading a file', () => {
      const upload = async (file: File) => {
        await selectMenuItem('Upload from computer');
        fireEvent.change(screen.getByTestId('ols-plugin__file-upload'), {
          target: { files: [file] },
        });
      };

      it('opens the file chooser', async () => {
        renderOnPage([undefined]);
        const openFileChooser = vi.spyOn(screen.getByTestId('ols-plugin__file-upload'), 'click');
        await selectMenuItem('Upload from computer');
        expect(openFileChooser).toHaveBeenCalled();
      });

      it('attaches the YAML file, named after the resource and the file', async () => {
        const { getState } = renderOnPage([undefined]);
        const yaml = 'kind: Deployment\nmetadata:\n  name: my-deploy\n  namespace: my-ns\n';
        await upload(new File([yaml], 'deploy.yaml'));

        await waitFor(() => expect(attachments(getState)).toHaveLength(1));
        expect(attachments(getState)[0]).toMatchObject({
          attachmentType: AttachmentTypes.YAML,
          kind: 'Deployment',
          name: 'my-deploy (deploy.yaml)',
          namespace: 'my-ns',
          value: yaml,
        });
      });

      it('resolves YAML merge keys when reading the resource metadata', async () => {
        const { getState } = renderOnPage([undefined]);
        const yaml =
          'x-meta: &meta\n  name: my-cm\n  namespace: my-ns\nkind: ConfigMap\nmetadata:\n  <<: *meta\n';
        await upload(new File([yaml], 'cm.yaml'));

        await waitFor(() => expect(attachments(getState)).toHaveLength(1));
        expect(attachments(getState)[0]).toMatchObject({
          kind: 'ConfigMap',
          name: 'my-cm (cm.yaml)',
          namespace: 'my-ns',
        });
      });

      it('names the attachment after the file when the YAML has no name or kind', async () => {
        const { getState } = renderOnPage([undefined]);
        await upload(new File(['replicas: 3\n'], 'values.yaml'));
        await waitFor(() => expect(attachments(getState)).toHaveLength(1));
        expect(attachments(getState)[0]).toMatchObject({ kind: '?', name: 'values.yaml' });
      });

      [
        ['is not YAML', 'key: [unclosed'],
        ['is not a YAML object', 'just a string'],
      ].forEach(([description, content]) => {
        it(`shows an error when the file ${description}`, async () => {
          const { getState } = renderOnPage([undefined]);
          await upload(new File([content], 'bad.yaml'));
          expect(await screen.findByText('Uploaded file is not valid YAML')).toBeVisible();
          expect(attachments(getState)).toEqual([]);
        });
      });

      it('rejects files larger than 1 MB', async () => {
        const { getState } = renderOnPage([undefined]);
        await upload(new File(['x'.repeat(1024 * 1024 + 1)], 'big.yaml'));
        expect(screen.getByText('Uploaded file is too large. Max size is 1 MB.')).toBeVisible();
        expect(attachments(getState)).toEqual([]);
      });

      it('hides the error when it is closed', async () => {
        renderOnPage([undefined]);
        await upload(new File(['x'.repeat(1024 * 1024 + 1)], 'big.yaml'));
        fireEvent.click(screen.getByRole('button', { name: /Close Danger alert/ }));
        expect(screen.queryByText('Failed to attach')).not.toBeInTheDocument();
      });
    });
  });
});
