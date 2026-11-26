// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AttachmentTypes } from '../src/attachments';
import useOpenOLS from '../src/hooks/useOpenOLS';
import { OLSAction, setIsTroubleshooting, setQuery } from '../src/redux-actions';
import { Attachment } from '../src/types';
import { renderHookWithStore } from './test-utils';

const attachment: Attachment = {
  attachmentType: AttachmentTypes.YAML,
  kind: 'Pod',
  name: 'my-pod',
  namespace: 'my-ns',
  value: 'kind: Pod',
};

const openOLSWith = (
  args: Parameters<ReturnType<typeof useOpenOLS>>,
  actions: OLSAction[] = [],
) => {
  const { result, store } = renderHookWithStore(() => useOpenOLS(), { actions });
  act(() => result.current(...args));
  return store.getState().plugins.ols;
};

describe('useOpenOLS', () => {
  it('opens OLS without changing the prompt when called without arguments', () => {
    const state = openOLSWith([], [setQuery('existing prompt')]);
    expect(state.get('isOpen')).toBe(true);
    expect(state.get('query')).toBe('existing prompt');
    expect(state.get('attachments').size).toBe(0);
    expect(state.get('autoSubmit')).toBe(false);
    expect(state.get('hidePrompt')).toBe(false);
  });

  it('sets the prompt', () => {
    expect(openOLSWith(['How do I scale a deployment?']).get('query')).toBe(
      'How do I scale a deployment?',
    );
  });

  it('adds the attachments', () => {
    const attachments = openOLSWith([
      undefined,
      [attachment, { ...attachment, name: 'other-pod', originalValue: 'kind: Pod\n' }],
    ]).get('attachments');
    expect(attachments.valueSeq().toJS()).toEqual([
      expect.objectContaining({ name: 'my-pod', value: 'kind: Pod' }),
      expect.objectContaining({ name: 'other-pod', originalValue: 'kind: Pod\n' }),
    ]);
  });

  it('submits the prompt immediately when requested', () => {
    expect(openOLSWith(['Help', undefined, true]).get('autoSubmit')).toBe(true);
  });

  [true, false].forEach((hidePrompt) => {
    it(`sets hidePrompt to ${hidePrompt}`, () => {
      expect(openOLSWith(['Help', undefined, false, hidePrompt]).get('hidePrompt')).toBe(
        hidePrompt,
      );
    });
  });

  [
    ['troubleshooting', false, true],
    ['ask', true, false],
    [undefined, true, true],
  ].forEach(([mode, initial, expected]) => {
    it(`sets isTroubleshooting to ${expected} for mode ${mode} when it was ${initial}`, () => {
      const state = openOLSWith(
        ['Help', undefined, false, false, mode as 'ask' | 'troubleshooting'],
        [setIsTroubleshooting(initial as boolean)],
      );
      expect(state.get('isTroubleshooting')).toBe(expected);
    });
  });
});
