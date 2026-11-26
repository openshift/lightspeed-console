// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import AttachmentsSizeAlert from '../src/components/AttachmentsSizeAlert';
import { attachmentSet } from '../src/redux-actions';
import { renderWithStore } from './test-utils';

const MAX_CHARS = 1000000;

const attach = (name: string, length: number) =>
  attachmentSet(AttachmentTypes.YAML, 'Pod', name, undefined, 'my-ns', 'x'.repeat(length));

describe('AttachmentsSizeAlert', () => {
  it('renders nothing when there are no attachments', () => {
    const { container } = renderWithStore(<AttachmentsSizeAlert />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the attachments total exactly the limit', () => {
    const { container } = renderWithStore(<AttachmentsSizeAlert />, {
      actions: [attach('pod-1', MAX_CHARS / 2), attach('pod-2', MAX_CHARS / 2)],
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('warns when the attachments together exceed the limit', () => {
    renderWithStore(<AttachmentsSizeAlert />, {
      actions: [attach('pod-1', MAX_CHARS / 2), attach('pod-2', MAX_CHARS / 2 + 1)],
    });
    expect(screen.getByText('Large prompt')).toBeVisible();
    expect(
      screen.getByText(
        `Total size of attachments exceeds ${MAX_CHARS.toLocaleString()} characters.`,
      ),
    ).toBeVisible();
  });
});
