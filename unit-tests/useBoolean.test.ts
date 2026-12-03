// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useBoolean } from '../src/hooks/useBoolean';
import { renderHook } from './test-utils';

describe('useBoolean', () => {
  [true, false].forEach((initialValue) => {
    it(`starts with the initial value ${initialValue}`, () => {
      const { result } = renderHook(() => useBoolean(initialValue));
      expect(result.current[0]).toBe(initialValue);
    });
  });

  it('toggles the value', () => {
    const { result } = renderHook(() => useBoolean(false));
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(false);
  });

  it('sets the value to true and false', () => {
    const { result } = renderHook(() => useBoolean(false));
    act(() => result.current[2]());
    expect(result.current[0]).toBe(true);
    act(() => result.current[3]());
    expect(result.current[0]).toBe(false);
  });

  it('sets the value directly', () => {
    const { result } = renderHook(() => useBoolean(false));
    act(() => result.current[4](true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[4](false));
    expect(result.current[0]).toBe(false);
  });

  it('keeps the same callbacks across renders', () => {
    const { result } = renderHook(() => useBoolean(false));
    const callbacks = result.current.slice(1);
    act(() => result.current[1]());
    result.current.slice(1).forEach((callback, i) => {
      expect(callback).toBe(callbacks[i]);
    });
  });
});
