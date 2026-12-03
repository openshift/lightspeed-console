// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import AttachEventsModal from '../src/components/AttachEventsModal';
import { advanceTimers, renderWithStore } from './test-utils';

class FakeWebSocket {
  close = vi.fn();
  onclose: () => void;
  onerror: () => void;
  onmessage: (e: { data: string }) => void;
  onopen: () => void;
  url: string;

  constructor(url: string) {
    this.url = url;
  }
}

let sockets: FakeWebSocket[];

const event = (name: string, type = 'ADDED') => ({
  object: { message: `Message for ${name}`, metadata: { managedFields: [{}], name } },
  type,
});

const renderModal = (props: Partial<React.ComponentProps<typeof AttachEventsModal>> = {}) => {
  const onClose = vi.fn();
  const result = renderWithStore(
    <AttachEventsModal
      isOpen
      kind="Pod"
      name="my-pod"
      namespace="my-ns"
      onClose={onClose}
      uid="pod-uid"
      {...props}
    />,
  );
  const socket = sockets.at(-1);
  return { ...result, onClose, socket };
};

const receive = (socket: FakeWebSocket, events: ReturnType<typeof event>[]) =>
  act(() => {
    events.forEach((e) => {
      socket.onmessage({ data: JSON.stringify(e) });
    });
  });

const eventNames = (count: number) => Array.from({ length: count }, (_, i) => `event-${i + 1}`);

const yamlText = () => screen.getByText(/Message for/).textContent;

describe('AttachEventsModal', () => {
  beforeEach(() => {
    sockets = [];
    vi.stubGlobal(
      'WebSocket',
      class extends FakeWebSocket {
        constructor(url: string) {
          super(url);
          sockets.push(this);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('watches the events for the resource', () => {
    const { socket } = renderModal();
    expect(socket.url).toBe(
      `ws://${window.location.host}/api/kubernetes/api/v1/namespaces/my-ns/events?fieldSelector=involvedObject.kind=Pod,involvedObject.name=my-pod,involvedObject.uid=pod-uid&watch=true`,
    );
  });

  it('does not watch events without a namespace', () => {
    renderModal({ namespace: undefined });
    expect(sockets).toHaveLength(0);
  });

  describe('while waiting for events', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('shows a spinner and gives up after 10 seconds', async () => {
      const { socket } = renderModal();
      act(() => socket.onopen());
      expect(screen.getByRole('progressbar')).toBeInTheDocument();

      await advanceTimers(10000);
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
      expect(screen.getByText('No events')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    });
  });

  it('shows the events as YAML, without their managedFields', () => {
    const { socket } = renderModal();
    receive(socket, [event('event-1'), event('event-2', 'MODIFIED'), event('event-3')]);
    expect(yamlText()).toContain('Message for event-1');
    expect(yamlText()).toContain('Message for event-3');
    expect(yamlText()).not.toContain('event-2');
    expect(yamlText()).not.toContain('managedFields');
    expect(screen.getByText('Most recent 2 events')).toBeVisible();
  });

  it('includes the 10 most recent events by default', () => {
    const { socket } = renderModal();
    receive(
      socket,
      eventNames(12).map((name) => event(name)),
    );
    expect(screen.getByText('Most recent 10 events')).toBeVisible();
    expect(yamlText()).not.toContain('event-2\n');
    expect(yamlText()).toContain('event-3');
    expect(yamlText()).toContain('event-12');
  });

  it('lets the user change the number of events', () => {
    const { socket } = renderModal();
    receive(
      socket,
      eventNames(3).map((name) => event(name)),
    );
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowLeft' });
    expect(screen.getByText('Most recent 2 events')).toBeVisible();
    expect(yamlText()).not.toContain('event-1');
  });

  it('explains when only one event is available', () => {
    const { socket } = renderModal();
    receive(socket, [event('event-1')]);
    expect(screen.getByText('Only one event available for this resource.')).toBeVisible();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('attaches the selected events', () => {
    const { onClose, socket, store } = renderModal();
    receive(socket, [event('event-1'), event('event-2')]);
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }));

    const attachments = store.getState().plugins.ols.get('attachments').valueSeq().toJS();
    expect(attachments).toEqual([
      expect.objectContaining({
        attachmentType: AttachmentTypes.Events,
        kind: 'Pod',
        name: 'my-pod',
        namespace: 'my-ns',
        value: yamlText(),
      }),
    ]);
    expect(onClose).toHaveBeenCalled();
  });

  it('shows an error when the WebSocket fails', () => {
    const { socket } = renderModal();
    act(() => socket.onerror());
    expect(screen.getByText('Failed to load events')).toBeVisible();
    expect(screen.getByText('Error loading events from WebSocket')).toBeVisible();
  });

  it('closes the WebSocket, clears the events and calls onClose when unmounted', () => {
    const { onClose, socket, store, unmount } = renderModal();
    receive(socket, [event('event-1')]);
    unmount();
    expect(socket.close).toHaveBeenCalled();
    expect(store.getState().plugins.ols.get('contextEvents')).toEqual([]);
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose when Cancel is clicked', () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});
