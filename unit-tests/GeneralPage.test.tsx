// @vitest-environment jsdom
import { consoleFetchJSON, useUserPreference } from '@openshift-console/dynamic-plugin-sdk';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Map as ImmutableMap } from 'immutable';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import GeneralPage from '../src/components/GeneralPage';
import { AuthStatus, useAuth } from '../src/hooks/useAuth';
import {
  attachmentSet,
  chatHistoryPush,
  OLSAction,
  setConversationID,
  userFeedbackDisable,
} from '../src/redux-actions';
import { Attachment, ChatEntry, Tool } from '../src/types';
import { renderWithStore } from './test-utils';

vi.mock('../src/hooks/useAuth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/hooks/useAuth')>()),
  useAuth: vi.fn(),
}));

// These components have their own tests
vi.mock('../src/components/ImportAction', () => ({
  default: ({ value }: { value: string }) => <div data-test="import-action">{value}</div>,
}));
vi.mock('../src/components/Prompt', () => ({
  default: ({ isCompact }: { isCompact: boolean }) => (
    <div data-test="prompt">{isCompact ? 'compact' : 'full'}</div>
  ),
}));
vi.mock('../src/components/ReadinessAlert', () => ({ default: (): null => null }));
vi.mock('../src/components/ResponseTools', () => ({
  default: () => <div data-test="response-tools" />,
}));
vi.mock('../src/components/ToolApproval', () => ({
  default: ({ toolID }: { toolID: string }) => <div data-test="tool-approval">{toolID}</div>,
}));

const mockPost = vi.mocked(consoleFetchJSON.post);
const writeText = vi.fn();

const attachment: Attachment = {
  attachmentType: AttachmentTypes.YAML,
  kind: 'Pod',
  name: 'my-pod',
  namespace: 'my-ns',
  value: 'kind: Pod',
};

const userEntry = (text: string, overrides: Partial<ChatEntry> = {}) =>
  chatHistoryPush({ text, who: 'user', ...overrides } as ChatEntry);

const aiEntry = (text: string, overrides: Partial<ChatEntry> = {}) =>
  chatHistoryPush({
    id: `ChatEntry_${text}`,
    isCancelled: false,
    isStreaming: false,
    isTruncated: false,
    text,
    who: 'ai',
    ...overrides,
  } as ChatEntry);

const renderPage = (
  actions: OLSAction[] = [],
  props: Partial<React.ComponentProps<typeof GeneralPage>> = {},
) => {
  const onClose = vi.fn();
  const result = renderWithStore(
    <GeneralPage ariaLabel="Lightspeed" className="my-class" onClose={onClose} {...props} />,
    { actions },
  );
  const getState = () => result.store.getState().plugins.ols;
  return { ...result, getState, onClose };
};

const aiMessage = () => screen.getByTestId('ols-plugin__chat-entry-ai');

describe('GeneralPage', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue([AuthStatus.Authorized]);
    vi.mocked(useUserPreference).mockReturnValue([true, vi.fn(), true]);
    Element.prototype.scrollIntoView = vi.fn();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });

  afterEach(() => {
    mockPost.mockReset();
    writeText.mockReset();
  });

  describe('page', () => {
    it('shows the title, the privacy notice and the prompt', () => {
      renderPage();
      expect(screen.getByRole('heading', { name: 'Red Hat OpenShift Lightspeed' })).toBeVisible();
      expect(screen.getByText('Important')).toBeVisible();
      expect(screen.getByTestId('prompt')).toHaveTextContent('compact');
    });

    it('welcomes first-time users', () => {
      vi.mocked(useUserPreference).mockReturnValue([false, vi.fn(), true]);
      renderPage();
      expect(screen.getByText('Welcome to OpenShift Lightspeed!')).toBeVisible();
    });

    it('does not welcome users who have used the chat before', () => {
      renderPage();
      expect(screen.queryByText('Welcome to OpenShift Lightspeed!')).not.toBeInTheDocument();
    });

    it('scrolls to the end of the chat history when opened', async () => {
      renderPage();
      await waitFor(() =>
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant' }),
      );
    });

    [
      [AuthStatus.NotAuthenticated, 'Not authenticated'],
      [AuthStatus.NotAuthorized, 'Not authorized'],
    ].forEach(([authStatus, title]) => {
      it(`shows an alert and hides the prompt when the user is ${title.toLowerCase()}`, () => {
        vi.mocked(useAuth).mockReturnValue([authStatus as AuthStatus]);
        renderPage();
        expect(screen.getByText(title)).toBeVisible();
        expect(screen.queryByTestId('prompt')).not.toBeInTheDocument();
      });
    });

    it('can be expanded when collapsed', () => {
      const onExpand = vi.fn();
      renderPage([], { onExpand });
      expect(screen.queryByTitle('Collapse')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTitle('Expand'));
      expect(onExpand).toHaveBeenCalled();
    });

    it('can be collapsed when expanded, and is not compact', () => {
      const onCollapse = vi.fn();
      renderPage([], { onCollapse });
      expect(screen.getByTestId('prompt')).toHaveTextContent('full');
      expect(screen.queryByTitle('Expand')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTitle('Collapse'));
      expect(onCollapse).toHaveBeenCalled();
    });

    it('can be minimized', () => {
      const { onClose } = renderPage();
      fireEvent.click(screen.getByTitle('Minimize'));
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe('chat history actions', () => {
    const history = [
      userEntry('Hidden prompt', { hidden: true }),
      aiEntry('Hidden answer'),
      userEntry('Why is my pod failing?'),
      aiEntry('It is out of memory.'),
      userEntry('How do I fix it?'),
      aiEntry('Still streaming', { isStreaming: true }),
    ];

    it('are only shown when there is chat history', () => {
      renderPage();
      expect(screen.queryByTestId('ols-plugin__clear-chat-button')).not.toBeInTheDocument();
      expect(screen.queryByTestId('ols-plugin__copy-conversation-button')).not.toBeInTheDocument();
    });

    it('clear the chat after confirmation', () => {
      const { getState } = renderPage([
        ...history,
        attachmentSet(AttachmentTypes.YAML, 'Pod', 'my-pod', undefined, 'my-ns', 'kind: Pod'),
        setConversationID('conversation-1'),
      ]);
      fireEvent.click(screen.getByTestId('ols-plugin__clear-chat-button'));
      fireEvent.click(screen.getByRole('button', { name: 'Erase and start new chat' }));

      expect(getState().get('chatHistory').size).toBe(0);
      expect(getState().get('attachments').size).toBe(0);
      expect(getState().get('conversationID')).toBeNull();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('keep the chat when clearing is cancelled', () => {
      const { getState } = renderPage(history);
      fireEvent.click(screen.getByTestId('ols-plugin__clear-chat-button'));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(getState().get('chatHistory').size).toBe(history.length);
    });

    it('copy the visible, finished conversation', async () => {
      renderPage(history);
      fireEvent.click(screen.getByTestId('ols-plugin__copy-conversation-button'));
      await waitFor(() =>
        expect(writeText).toHaveBeenCalledWith(
          'OpenShift Lightspeed: Hidden answer\n\nYou: Why is my pod failing?\n\nOpenShift Lightspeed: It is out of memory.\n\nYou: How do I fix it?',
        ),
      );
    });

    it('do not copy a conversation with no text', async () => {
      renderPage([aiEntry('', { isStreaming: true })]);
      fireEvent.click(screen.getByTestId('ols-plugin__copy-conversation-button'));
      // Let the click handler finish
      await act(async () => {});
      expect(writeText).not.toHaveBeenCalled();
    });

    it('log an error when the conversation cannot be copied', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      writeText.mockRejectedValue(new Error('Denied'));
      renderPage(history);
      fireEvent.click(screen.getByTestId('ols-plugin__copy-conversation-button'));
      await waitFor(() =>
        expect(consoleError).toHaveBeenCalledWith(
          'Failed to copy conversation to clipboard: ',
          expect.any(Error),
        ),
      );
      consoleError.mockRestore();
    });
  });

  describe('user prompts', () => {
    it('shows the prompt text', () => {
      renderPage([userEntry('Why is my pod failing?')]);
      expect(screen.getByTestId('ols-plugin__chat-entry-user')).toHaveTextContent(
        'Why is my pod failing?',
      );
    });

    it('does not show hidden prompts', () => {
      renderPage([userEntry('Hidden prompt', { hidden: true })]);
      expect(screen.queryByTestId('ols-plugin__chat-entry-user')).not.toBeInTheDocument();
    });

    it('shows the attachments that were sent with the prompt', () => {
      renderPage([
        userEntry('Why is my pod failing?', {
          attachments: ImmutableMap({ 'attachment-1': attachment }),
        } as Partial<ChatEntry>),
      ]);
      fireEvent.click(screen.getByRole('button', { name: /Context/ }));
      expect(screen.getByText('my-pod')).toBeVisible();
    });
  });

  describe('responses', () => {
    it('shows the response as markdown', () => {
      renderPage([aiEntry('The pod is **out of memory**.')]);
      expect(within(aiMessage()).getByText('out of memory').tagName).toBe('STRONG');
    });

    it('shows a loading indicator until the first text arrives', () => {
      renderPage([aiEntry('', { isStreaming: true })]);
      expect(aiMessage().querySelector('.pf-chatbot__message-loading')).toBeInTheDocument();
    });

    it('copies the response', async () => {
      renderPage([aiEntry('The pod is **out of memory**.')]);
      fireEvent.click(within(aiMessage()).getByRole('button', { name: 'Copy' }));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith('The pod is **out of memory**.'));
    });

    it('offers to import YAML code blocks into the console', () => {
      renderPage([aiEntry('Apply this:\n\n```yaml\nkind: Pod\n```\n\n```bash\noc get pods\n```')]);
      expect(screen.getAllByTestId('import-action').map((e) => e.textContent)).toEqual([
        'kind: Pod\n',
      ]);
    });

    it('does not offer to import code blocks while the response is streaming', () => {
      renderPage([aiEntry('```yaml\nkind: Pod\n```', { isStreaming: true })]);
      expect(screen.queryByTestId('import-action')).not.toBeInTheDocument();
    });

    it('lists the referenced documents that have valid URLs', () => {
      /* oxlint-disable eslint-js/camelcase */
      renderPage([
        aiEntry('Answer', {
          references: [
            { doc_title: 'Pods', doc_url: 'https://docs.example/pods' },
            { doc_title: 'Not a URL', doc_url: 'pods.html' },
            { doc_title: 'Deployments', doc_url: 'https://docs.example/deployments' },
          ],
        }),
      ]);
      /* oxlint-enable eslint-js/camelcase */
      expect(within(aiMessage()).getByRole('link', { name: /Pods/ })).toHaveAttribute(
        'href',
        'https://docs.example/pods',
      );
      expect(within(aiMessage()).getByText('2 sources')).toBeVisible();
    });

    it('shows an error with no actions', () => {
      renderPage([aiEntry('', { error: { message: 'Service unavailable' } })]);
      expect(screen.getByText('Error querying OpenShift Lightspeed service')).toBeVisible();
      expect(screen.getByText('Service unavailable')).toBeVisible();
      expect(within(aiMessage()).queryByRole('button', { name: 'Copy' })).not.toBeInTheDocument();
    });

    it('shows an error with more information', () => {
      renderPage([
        aiEntry('', { error: { message: 'Model unavailable', moreInfo: 'Try again later' } }),
      ]);
      expect(screen.getByText('Model unavailable')).toBeVisible();
    });

    it('shows when the history is being compressed', () => {
      renderPage([aiEntry('', { historyCompression: { status: 'compressing' } })]);
      expect(screen.getByText('Compressing history...')).toBeVisible();
    });

    it('does not show history compression for a cancelled response', () => {
      renderPage([
        aiEntry('', { historyCompression: { status: 'compressing' }, isCancelled: true }),
      ]);
      expect(screen.queryByText('Compressing history...')).not.toBeInTheDocument();
      expect(screen.getByText('Cancelled')).toBeVisible();
    });

    it('shows how long compressing the history took', async () => {
      renderPage([aiEntry('Answer', { historyCompression: { durationMs: 1500, status: 'done' } })]);
      // The tooltip listens for mouseenter, which doesn't bubble, on the alert itself
      fireEvent.mouseEnter(
        screen.getByText('History compressed').closest('.ols-plugin__history-compressed'),
      );
      expect(await screen.findByRole('tooltip')).toHaveTextContent('Compressed in 1.50 seconds');
    });

    it('shows when the history was truncated', () => {
      renderPage([aiEntry('Answer', { isTruncated: true })]);
      expect(screen.getByText('History truncated')).toBeVisible();
    });

    it('shows the tool calls and asks for approval of pending ones', () => {
      const tools = ImmutableMap({
        approved: { isApproved: true, isUserApproval: true },
        denied: { isDenied: true, isUserApproval: true },
        pending: { isUserApproval: true },
        regular: {},
      } as Record<string, Partial<Tool>>);
      renderPage([aiEntry('Answer', { tools } as Partial<ChatEntry>)]);
      expect(screen.getAllByTestId('tool-approval').map((e) => e.textContent)).toEqual(['pending']);
      expect(screen.getByTestId('response-tools')).toBeInTheDocument();
    });
  });

  describe('user feedback', () => {
    const history = [
      userEntry('Why is my pod failing?', {
        attachments: ImmutableMap({ 'attachment-1': attachment }),
      } as Partial<ChatEntry>),
      aiEntry('It is out of memory.'),
      setConversationID('conversation-1'),
    ];

    it('is not offered when disabled', () => {
      renderPage([...history, userFeedbackDisable()]);
      expect(screen.queryByRole('button', { name: 'Good response' })).not.toBeInTheDocument();
    });

    [
      ['Good response', 1],
      ['Bad response', -1],
    ].forEach(([button, sentiment]) => {
      it(`sends the feedback with sentiment ${sentiment} when the user clicks ${button}`, async () => {
        mockPost.mockResolvedValue({});
        renderPage(history);
        fireEvent.click(screen.getByRole('button', { name: button as string }));
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Very helpful' } });
        fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

        /* oxlint-disable eslint-js/camelcase */
        expect(mockPost).toHaveBeenCalledWith(
          '/api/proxy/plugin/lightspeed-console-plugin/ols/v1/feedback',
          {
            conversation_id: 'conversation-1',
            llm_response: 'It is out of memory.',
            sentiment,
            user_feedback: 'Very helpful',
            user_question: `Why is my pod failing?\n---\nThe attachments that were sent with the prompt are shown below.\n${JSON.stringify(
              [
                {
                  attachment_type: 'api object',
                  content: 'kind: Pod',
                  content_type: 'application/yaml',
                },
              ],
              null,
              2,
            )}`,
          },
          expect.any(Object),
          5 * 60 * 1000,
        );
        /* oxlint-enable eslint-js/camelcase */
        expect(await screen.findByText(/Thank you/)).toBeVisible();
      });
    });

    it('sends only the question when there were no attachments', async () => {
      mockPost.mockResolvedValue({});
      renderPage([userEntry('Why is my pod failing?'), aiEntry('It is out of memory.')]);
      fireEvent.click(screen.getByRole('button', { name: 'Good response' }));
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
      expect(mockPost.mock.calls[0][1]).toMatchObject({
        // oxlint-disable-next-line eslint-js/camelcase
        user_feedback: '',
        // oxlint-disable-next-line eslint-js/camelcase
        user_question: 'Why is my pod failing?',
      });
      expect(await screen.findByText(/Thank you/)).toBeVisible();
    });

    it('shows an error when the feedback cannot be sent', async () => {
      mockPost.mockRejectedValue({ json: { detail: 'Feedback is disabled' } });
      renderPage(history);
      fireEvent.click(screen.getByRole('button', { name: 'Bad response' }));
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
      expect(await screen.findByText('Error submitting feedback')).toBeVisible();
      expect(screen.getByText('Feedback is disabled')).toBeVisible();
    });
  });
});
