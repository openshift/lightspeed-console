// @vitest-environment jsdom
import { consoleFetchJSON } from '@openshift-console/dynamic-plugin-sdk';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Map as ImmutableMap } from 'immutable';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import Feedback from '../src/components/Feedback';
import { chatHistoryPush, OLSAction } from '../src/redux-actions';
import { Attachment, ChatEntry } from '../src/types';
import { click, renderWithStore } from './test-utils';

const mockPost = vi.mocked(consoleFetchJSON.post);
const writeText = vi.fn();

const attachment: Attachment = {
  attachmentType: AttachmentTypes.YAML,
  kind: 'Pod',
  name: 'my-pod',
  namespace: 'my-ns',
  value: 'kind: Pod',
};

const history = (userEntry: Partial<ChatEntry> = {}): OLSAction[] => [
  chatHistoryPush({ text: 'Why is my pod failing?', who: 'user', ...userEntry } as ChatEntry),
  chatHistoryPush({
    id: 'entry-1',
    isCancelled: false,
    isStreaming: false,
    isTruncated: false,
    text: 'It is **out of memory**.',
    who: 'ai',
  }),
];

const renderFeedback = (actions = history()) => {
  const result = renderWithStore(<Feedback conversationID="conversation-1" entryIndex={1} />, {
    actions,
  });
  const userFeedback = () =>
    result.store.getState().plugins.ols.getIn(['chatHistory', 1, 'userFeedback'])?.toJS();
  return { ...result, userFeedback };
};

// The thumbs up and down actions are clickable elements with no role or accessible name
const thumbsUp = () => document.querySelectorAll<HTMLElement>('.ols-plugin__response-action')[0];
const thumbsDown = () => document.querySelectorAll<HTMLElement>('.ols-plugin__response-action')[1];

const FORM_TITLE = 'Why did you choose this rating?';

describe('Feedback', () => {
  beforeEach(() => {
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });

  afterEach(() => {
    mockPost.mockReset();
    writeText.mockReset();
  });

  [
    ['thumbs up', thumbsUp, 1],
    ['thumbs down', thumbsDown, -1],
  ].forEach(([description, thumb, sentiment]) => {
    it(`asks why after ${description}`, async () => {
      const { userFeedback } = renderFeedback();
      await click((thumb as () => HTMLElement)());
      expect(screen.getByText(FORM_TITLE)).toBeVisible();
      expect(userFeedback()).toMatchObject({ isOpen: true, sentiment });
    });
  });

  it('clears the rating when the same thumb is clicked again', async () => {
    const { userFeedback } = renderFeedback();
    await click(thumbsUp());
    await click(thumbsUp());
    expect(userFeedback().sentiment).toBeUndefined();
    expect(screen.queryByText(FORM_TITLE)).not.toBeInTheDocument();
  });

  it('closes the form when the close button is clicked', async () => {
    const { userFeedback } = renderFeedback();
    await click(thumbsDown());
    await click(screen.getByRole('button', { name: 'Close' }));
    expect(userFeedback().isOpen).toBe(false);
    expect(screen.queryByText(FORM_TITLE)).not.toBeInTheDocument();
  });

  it('sends the feedback, including the attachments that were sent with the prompt', async () => {
    mockPost.mockResolvedValue({});
    const { userFeedback } = renderFeedback(
      history({ attachments: ImmutableMap({ 'attachment-1': attachment }) } as Partial<ChatEntry>),
    );
    await click(thumbsUp());
    fireEvent.change(screen.getByRole('textbox', { name: 'Provide additional feedback' }), {
      target: { value: 'Very helpful' },
    });
    await click(screen.getByRole('button', { name: 'Submit' }));

    /* oxlint-disable eslint-js/camelcase */
    expect(mockPost).toHaveBeenCalledWith(
      '/api/proxy/plugin/lightspeed-console-plugin/ols/v1/feedback',
      {
        conversation_id: 'conversation-1',
        llm_response: 'It is **out of memory**.',
        sentiment: 1,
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
    expect(await screen.findByText('Thank you for your feedback!')).toBeVisible();
    expect(userFeedback().isOpen).toBe(false);
    expect(screen.queryByText(FORM_TITLE)).not.toBeInTheDocument();
  });

  it('sends only the question when there were no attachments', async () => {
    mockPost.mockResolvedValue({});
    renderFeedback();
    await click(thumbsDown());
    await click(screen.getByRole('button', { name: 'Submit' }));
    // oxlint-disable-next-line eslint-js/camelcase
    expect(mockPost.mock.calls[0][1]).toMatchObject({ user_question: 'Why is my pod failing?' });
    expect(await screen.findByText('Thank you for your feedback!')).toBeVisible();
  });

  it('shows an error when the feedback cannot be sent', async () => {
    mockPost.mockRejectedValue({ json: { detail: 'Feedback is disabled' } });
    renderFeedback();
    await click(thumbsDown());
    await click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('Error submitting feedback')).toBeVisible();
    expect(screen.getByText('Feedback is disabled')).toBeVisible();
    expect(screen.queryByText('Thank you for your feedback!')).not.toBeInTheDocument();
  });

  it('copies the response', async () => {
    renderFeedback();
    await click(screen.getByRole('button', { name: 'Copy to clipboard' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('It is **out of memory**.'));
  });
});
