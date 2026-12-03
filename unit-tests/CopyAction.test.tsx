// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CopyAction from '../src/components/CopyAction';
import { advanceTimers, click } from './test-utils';

describe('CopyAction', () => {
  const writeText = vi.fn();

  beforeEach(() => {
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });

  afterEach(() => {
    writeText.mockReset();
  });

  it('copies the value to the clipboard when clicked', async () => {
    render(<CopyAction value="oc get pods" />);
    await click(screen.getByRole('button', { name: 'Copy to clipboard' }));
    expect(writeText).toHaveBeenCalledWith('oc get pods');
  });

  it('copies markdown as rich text when isMarkdown is set', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write, writeText },
    });
    vi.stubGlobal(
      'ClipboardItem',
      class {
        static supports = () => true;
      },
    );
    try {
      render(<CopyAction isMarkdown value="**Bold** text" />);
      await click(screen.getByRole('button', { name: 'Copy to clipboard' }));
      expect(write).toHaveBeenCalledTimes(1);
      expect(writeText).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows a tooltip on hover', async () => {
    render(<CopyAction value="oc get pods" />);
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Copy to clipboard' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Copy to clipboard');
  });

  it('shows a tooltip confirming the copy', async () => {
    render(<CopyAction value="oc get pods" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy to clipboard' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Copied');
  });

  describe('after the tooltip has hidden', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('goes back to "Copy to clipboard"', async () => {
      render(<CopyAction value="oc get pods" />);
      const button = screen.getByRole('button', { name: 'Copy to clipboard' });
      fireEvent.click(button);
      await advanceTimers(1000);
      expect(screen.getByRole('tooltip')).toHaveTextContent('Copied');

      fireEvent.mouseLeave(button);
      await advanceTimers(5000);
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

      fireEvent.mouseEnter(button);
      await advanceTimers(1000);
      expect(screen.getByRole('tooltip')).toHaveTextContent('Copy to clipboard');
    });
  });
});
