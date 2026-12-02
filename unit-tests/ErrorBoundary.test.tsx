// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import ErrorBoundary from '../src/components/ErrorBoundary';
import { silenceRenderErrors } from './test-utils';

const Broken = (): React.ReactElement => {
  throw new Error('Something broke');
};

describe('ErrorBoundary', () => {
  let silenced: ReturnType<typeof silenceRenderErrors>;

  beforeEach(() => {
    silenced = silenceRenderErrors();
  });

  afterEach(() => {
    silenced.restore();
  });

  it('renders its children', () => {
    render(
      <ErrorBoundary>
        <div data-test="child" />
      </ErrorBoundary>,
    );
    expect(screen.getByTestId('child')).toBeInTheDocument();
  });

  it('renders nothing instead of children that throw, without affecting the rest of the page', () => {
    render(
      <>
        <ErrorBoundary>
          <div data-test="sibling-in-boundary" />
          <Broken />
        </ErrorBoundary>
        <div data-test="outside-boundary" />
      </>,
    );
    expect(screen.queryByTestId('sibling-in-boundary')).not.toBeInTheDocument();
    expect(screen.getByTestId('outside-boundary')).toBeInTheDocument();
  });

  it('logs the error', () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(silenced.consoleError).toHaveBeenCalledWith(
      expect.stringContaining(
        'Caught OpenShift Lightspeed plugin error:\nMessage: "Something broke"',
      ),
    );
  });
});
