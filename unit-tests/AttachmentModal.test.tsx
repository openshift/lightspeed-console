// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import AttachmentModal from '../src/components/AttachmentModal';
import { attachmentSet, openAttachmentSet } from '../src/redux-actions';
import { Attachment } from '../src/types';
import { renderWithStore } from './test-utils';

// The real CodeEditor uses Monaco, which doesn't run in jsdom
vi.mock('@patternfly/react-code-editor', () => ({
  CodeEditor: ({
    code,
    customControls,
    language,
    onChange,
  }: {
    code: string;
    customControls: React.ReactNode;
    language: string;
    onChange: (value: string) => void;
  }) => (
    <div>
      {customControls}
      <textarea
        data-language={language}
        data-test="code-editor"
        defaultValue={code}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  ),
  Language: { plaintext: 'plaintext', yaml: 'yaml' },
}));

const attachment: Attachment = {
  attachmentType: AttachmentTypes.YAML,
  kind: 'Pod',
  name: 'my-pod',
  namespace: 'my-ns',
  value: 'kind: Pod',
};

const renderModal = (open: Attachment & { isEditable?: boolean } = attachment) =>
  renderWithStore(<AttachmentModal />, {
    actions: [
      attachmentSet(
        open.attachmentType,
        open.kind,
        open.name,
        open.ownerName,
        open.namespace,
        open.value,
        open.originalValue,
      ),
      openAttachmentSet(open),
    ],
  });

const getAttachments = (store: ReturnType<typeof renderModal>['store']) =>
  store.getState().plugins.ols.get('attachments').valueSeq().toJS();

const edit = (value: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByTestId('code-editor'), { target: { value } });
};

describe('AttachmentModal', () => {
  it('renders nothing when no attachment is open', () => {
    renderWithStore(<AttachmentModal />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the attachment', () => {
    renderModal();
    expect(screen.getByText('Preview attachment')).toBeVisible();
    expect(screen.getByText('my-pod')).toBeVisible();
    expect(screen.getByTestId('resource-icon')).toHaveTextContent('Pod');
    expect(screen.getByText('kind: Pod')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy to clipboard' })).toBeVisible();
  });

  it('closes when Dismiss is clicked', () => {
    const { store } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(store.getState().plugins.ols.get('openAttachment')).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('can only be edited when the attachment is editable', () => {
    renderModal();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  [
    [AttachmentTypes.YAML, 'yaml'],
    [AttachmentTypes.Log, 'plaintext'],
  ].forEach(([attachmentType, language]) => {
    it(`edits a ${attachmentType} attachment as ${language}`, () => {
      renderModal({ ...attachment, attachmentType, isEditable: true });
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      const editor = screen.getByTestId('code-editor');
      expect(editor).toHaveValue('kind: Pod');
      expect(editor).toHaveAttribute('data-language', language);
    });
  });

  it('saves the edited value and keeps the original value', () => {
    const { store } = renderModal({ ...attachment, isEditable: true });
    edit('kind: Deployment');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(getAttachments(store)).toEqual([
      expect.objectContaining({ originalValue: 'kind: Pod', value: 'kind: Deployment' }),
    ]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the first original value when an edited attachment is edited again', () => {
    const { store } = renderModal({
      ...attachment,
      isEditable: true,
      originalValue: 'kind: Pod',
      value: 'kind: Deployment',
    });
    edit('kind: StatefulSet');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(getAttachments(store)).toEqual([
      expect.objectContaining({ originalValue: 'kind: Pod', value: 'kind: StatefulSet' }),
    ]);
  });

  it('leaves the attachment unchanged when saved without edits', () => {
    const { store } = renderModal({ ...attachment, isEditable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(getAttachments(store)).toEqual([expect.objectContaining({ value: 'kind: Pod' })]);
    expect(getAttachments(store)[0].originalValue).toBeUndefined();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('discards edits when Cancel is clicked', () => {
    const { store } = renderModal({ ...attachment, isEditable: true });
    edit('kind: Deployment');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('kind: Pod')).toBeVisible();
    expect(getAttachments(store)).toEqual([expect.objectContaining({ value: 'kind: Pod' })]);
  });

  it('only offers to revert an attachment that has been edited', () => {
    renderModal();
    expect(screen.queryByRole('button', { name: 'Revert to original' })).not.toBeInTheDocument();
  });

  it('reverts an edited attachment to its original value', () => {
    const { store } = renderModal({
      ...attachment,
      originalValue: 'kind: Pod',
      value: 'kind: Deployment',
    });
    expect(screen.getByText('kind: Deployment')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Revert to original' }));

    expect(screen.getByText('kind: Pod')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Revert to original' })).not.toBeInTheDocument();
    expect(getAttachments(store)).toEqual([
      expect.objectContaining({ originalValue: 'kind: Pod', value: 'kind: Pod' }),
    ]);
  });
});
