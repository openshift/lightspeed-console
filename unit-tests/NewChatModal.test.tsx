// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import NewChatModal from '../src/components/NewChatModal';

const renderModal = (isOpen = true) => {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(<NewChatModal isOpen={isOpen} onClose={onClose} onConfirm={onConfirm} />);
  return { onClose, onConfirm };
};

describe('NewChatModal', () => {
  it('renders nothing when closed', () => {
    renderModal(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks the user to confirm erasing the chat', () => {
    renderModal();
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByText('Confirm chat deletion')).toBeVisible();
    expect(screen.getByText(/This action cannot be undone/)).toBeVisible();
  });

  it('calls onConfirm when the user confirms', () => {
    const { onClose, onConfirm } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Erase and start new chat' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('calls onClose when the user cancels', () => {
    const { onClose, onConfirm } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('calls onClose when the close button is clicked', () => {
    const { onClose, onConfirm } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
