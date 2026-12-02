// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import NullContextProvider from '../src/components/NullContextProvider';

describe('NullContextProvider', () => {
  it('renders its children', () => {
    render(
      <NullContextProvider value={null}>
        <div data-test="child" />
      </NullContextProvider>,
    );
    expect(screen.getByTestId('child')).toBeInTheDocument();
  });
});
