// @vitest-environment jsdom
import { consoleFetchJSON, useUserPreference } from '@openshift-console/dynamic-plugin-sdk';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Popover from '../src/components/Popover';
import { openOLS } from '../src/redux-actions';
import { advanceTimers, renderWithStore, silenceRenderErrors } from './test-utils';

type GeneralPageProps = {
  className: string;
  onClose: () => void;
  onCollapse?: () => void;
  onExpand?: () => void;
};

const generalPage = vi.hoisted(() => ({ shouldThrow: false }));

vi.mock('../src/components/GeneralPage', () => ({
  default: ({ className, onClose, onCollapse, onExpand }: GeneralPageProps) => {
    if (generalPage.shouldThrow) {
      throw new Error('GeneralPage failed');
    }
    return (
      <div className={className} data-test="general-page">
        <button onClick={onClose}>Close chat</button>
        {onCollapse && <button onClick={onCollapse}>Collapse chat</button>}
        {onExpand && <button onClick={onExpand}>Expand chat</button>}
      </div>
    );
  },
}));

const mockFetch = vi.mocked(consoleFetchJSON);
const setHasClosedChat = vi.fn();

const TITLE = 'Red Hat OpenShift Lightspeed';

type Preferences = {
  hasClosedChat?: boolean;
  isHidden?: boolean;
  isLoaded?: boolean;
  theme?: string;
};

const mockPreferences = ({
  hasClosedChat = true,
  isHidden = false,
  isLoaded = true,
  theme = 'light',
}: Preferences = {}) => {
  const preferences: Record<string, unknown> = {
    'console.hideLightspeedButton': isHidden,
    'console.theme': theme,
    'lightspeed.hasClosedChat': hasClosedChat,
  };
  vi.mocked(useUserPreference).mockImplementation((key: string) => [
    preferences[key],
    key === 'lightspeed.hasClosedChat' ? setHasClosedChat : vi.fn(),
    isLoaded,
  ]);
};

const renderPopover = ({
  isOpen = false,
  ...preferences
}: Preferences & { isOpen?: boolean } = {}) => {
  mockPreferences(preferences);
  return renderWithStore(<Popover />, { actions: isOpen ? [openOLS()] : [] });
};

const isOLSOpen = (store: ReturnType<typeof renderPopover>['store']) =>
  store.getState().plugins.ols.get('isOpen');

describe('Popover', () => {
  beforeEach(() => {
    generalPage.shouldThrow = false;
    mockFetch.mockResolvedValue({ status: { enabled: true } });
  });

  afterEach(() => {
    mockFetch.mockReset();
    setHasClosedChat.mockReset();
  });

  describe('user feedback status', () => {
    it('checks whether user feedback is enabled', async () => {
      const { store } = renderPopover();
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/proxy/plugin/lightspeed-console-plugin/ols/v1/feedback/status',
        'get',
        expect.any(Object),
        5 * 60 * 1000,
      );
      // Let the request settle
      await act(async () => {});
      expect(store.getState().plugins.ols.get('isUserFeedbackEnabled')).toBe(true);
    });

    it('disables user feedback when the service has it disabled', async () => {
      mockFetch.mockResolvedValue({ status: { enabled: false } });
      const { store } = renderPopover();
      await waitFor(() =>
        expect(store.getState().plugins.ols.get('isUserFeedbackEnabled')).toBe(false),
      );
    });

    it('logs an error when the status cannot be fetched', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      mockFetch.mockRejectedValue(new Error('Unavailable'));
      const { store } = renderPopover();
      await waitFor(() =>
        expect(consoleError).toHaveBeenCalledWith(
          'Error fetching user feedback status:',
          expect.any(Error),
        ),
      );
      expect(store.getState().plugins.ols.get('isUserFeedbackEnabled')).toBe(true);
      consoleError.mockRestore();
    });
  });

  it('renders nothing when Lightspeed is hidden', () => {
    const { container } = renderPopover({ isHidden: true, isOpen: true });
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a button that opens the chat', async () => {
    const { store } = renderPopover();
    expect(screen.queryByTestId('general-page')).not.toBeInTheDocument();

    const button = screen.getByRole('button', { name: TITLE });
    fireEvent.mouseEnter(button);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(TITLE);

    fireEvent.click(button);
    expect(isOLSOpen(store)).toBe(true);
    expect(screen.getByTestId('general-page')).toBeVisible();
  });

  it('shows the collapsed chat when open, which can be expanded and collapsed', () => {
    renderPopover({ isOpen: true });
    const page = () => screen.getByTestId('general-page');
    expect(page()).toHaveClass('ols-plugin__popover--collapsed');

    fireEvent.click(screen.getByRole('button', { name: 'Expand chat' }));
    expect(page()).toHaveClass('ols-plugin__popover--expanded');
    expect(screen.queryByRole('button', { name: 'Expand chat' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse chat' }));
    expect(page()).toHaveClass('ols-plugin__popover--collapsed');
  });

  [
    ['the chat', 'Close chat'],
    ['the popover button', TITLE],
  ].forEach(([description, buttonName]) => {
    it(`closes the chat from ${description}`, () => {
      const { store } = renderPopover({ isOpen: true });
      fireEvent.click(screen.getByRole('button', { name: buttonName }));
      expect(isOLSOpen(store)).toBe(false);
      expect(screen.queryByTestId('general-page')).not.toBeInTheDocument();
    });
  });

  it('uses the dark theme classes when the console uses the dark theme', () => {
    renderPopover({ isOpen: true, theme: 'dark' });
    expect(screen.getByTestId('general-page')).toHaveClass('ols-plugin__popover--dark');
    expect(screen.getByTestId('ols-plugin__popover-button')).toHaveClass(
      'ols-plugin__popover-button--dark',
    );
  });

  it('renders nothing when the chat throws', () => {
    const { restore } = silenceRenderErrors();
    generalPage.shouldThrow = true;
    const { container } = renderPopover({ isOpen: true });
    expect(container).toBeEmptyDOMElement();
    restore();
  });

  describe('for first-time users', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('opens the chat automatically after a short delay', async () => {
      const { store } = renderPopover({ hasClosedChat: false });
      await advanceTimers(400);
      expect(isOLSOpen(store)).toBe(false);
      await advanceTimers(100);
      expect(isOLSOpen(store)).toBe(true);
    });

    [
      ['users who have closed the chat before', { hasClosedChat: true }],
      ['when Lightspeed is hidden', { hasClosedChat: false, isHidden: true }],
      ['before the preferences have loaded', { hasClosedChat: false, isLoaded: false }],
    ].forEach(([description, preferences]) => {
      it(`does not open the chat automatically for ${description}`, async () => {
        const { store } = renderPopover(preferences as Preferences);
        await advanceTimers(1000);
        expect(isOLSOpen(store)).toBe(false);
      });
    });

    it('remembers when the user closes the chat for the first time', () => {
      renderPopover({ hasClosedChat: false, isOpen: true });
      fireEvent.click(screen.getByRole('button', { name: 'Close chat' }));
      expect(setHasClosedChat).toHaveBeenCalledWith(true);
    });

    it('does not save the preference again for users who have closed the chat before', () => {
      renderPopover({ hasClosedChat: true, isOpen: true });
      fireEvent.click(screen.getByRole('button', { name: 'Close chat' }));
      expect(setHasClosedChat).not.toHaveBeenCalled();
    });
  });
});
