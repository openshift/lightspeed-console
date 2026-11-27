import { Map as ImmutableMap } from 'immutable';
import * as React from 'react';
import { Provider } from 'react-redux';
import { act, fireEvent, render, RenderOptions } from '@testing-library/react';
import { vi } from 'vitest';

import { chatHistoryPush, chatHistoryUpdateTool, OLSAction } from '../src/redux-actions';
import reducer, { OLSState, State } from '../src/redux-reducers';
import { Tool } from '../src/types';

// Like Testing Library's renderHook, which it only includes from v13, which requires React 18
export const renderHook = <Result,>(
  hook: () => Result,
  { wrapper }: { wrapper?: React.ComponentType<{ children: React.ReactNode }> } = {},
) => {
  const result = { current: undefined as Result };
  const TestComponent: React.FC = () => {
    result.current = hook();
    return null;
  };
  const { rerender, unmount } = render(<TestComponent />, { wrapper });
  return { rerender: () => rerender(<TestComponent />), result, unmount };
};

// Minimal Redux store that uses the real OLS reducer, so components see the same state shape the
// console provides
const createStore = (actions: OLSAction[]) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const initialOLSState = reducer(undefined as OLSState, { type: '' } as any);
  let state: State = {
    plugins: { ols: actions.reduce(reducer, initialOLSState) },
    sdkCore: { user: { username: 'test-user' } },
  };
  const listeners = new Set<() => void>();

  return {
    dispatch: (action: OLSAction) => {
      state = { ...state, plugins: { ols: reducer(state.plugins.ols, action) } };
      listeners.forEach((listener) => {
        listener();
      });
      return action;
    },
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

type RenderWithStoreOptions = Omit<RenderOptions, 'wrapper'> & {
  // Actions to dispatch before rendering to set up the initial state
  actions?: OLSAction[];
};

const storeWrapper = (store: ReturnType<typeof createStore>) => {
  // React-redux 7 types require a full Redux store, but the components only use these methods
  const providerStore = store as unknown as React.ComponentProps<typeof Provider>['store'];
  const StoreWrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={providerStore}>{children}</Provider>
  );
  return StoreWrapper;
};

export const renderWithStore = (
  ui: React.ReactElement,
  { actions = [], ...options }: RenderWithStoreOptions = {},
) => {
  const store = createStore(actions);
  return { ...render(ui, { ...options, wrapper: storeWrapper(store) }), store };
};

export const renderHookWithStore = <Result,>(
  hook: () => Result,
  { actions = [] }: { actions?: OLSAction[] } = {},
) => {
  const store = createStore(actions);
  return { ...renderHook(hook, { wrapper: storeWrapper(store) }), store };
};

// With fake timers enabled, lets pending promises settle and runs any timers due in the next `ms`
// milliseconds, applying the resulting React updates
export const advanceTimers = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

// Actions that add an AI chat entry with the given tools, in the same way as Prompt does while
// streaming a response
export const chatEntryWithTools = (
  id: string,
  tools: Record<string, Partial<Tool>>,
): OLSAction[] => [
  chatHistoryPush({
    id,
    isCancelled: false,
    isStreaming: false,
    isTruncated: false,
    text: '',
    tools: ImmutableMap(),
    who: 'ai',
  }),
  ...Object.entries(tools).map(([toolID, tool]) => chatHistoryUpdateTool(id, toolID, tool)),
];

// For tests of components that throw while rendering. Silences the errors that React logs, and that
// jsdom reports when React rethrows the error, and returns the console.error spy and a function to
// restore both.
export const silenceRenderErrors = () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const preventDefault = (e: ErrorEvent) => e.preventDefault();
  window.addEventListener('error', preventDefault);
  const restore = () => {
    consoleError.mockRestore();
    window.removeEventListener('error', preventDefault);
  };
  return { consoleError, restore };
};

// PatternFly positions tooltips and menus in a promise callback, so a synchronous click that opens
// one leaves a React update outside act(). This clicks inside an async act() so that update is
// applied before the test continues.
export const click = (element: Element) =>
  act(async () => {
    fireEvent.click(element);
  });
