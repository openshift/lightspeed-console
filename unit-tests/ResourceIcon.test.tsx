// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import ResourceIcon from '../src/components/ResourceIcon';

describe('ResourceIcon', () => {
  it('passes the kind through to the console resource icon', () => {
    render(<ResourceIcon kind="Pod" />);
    expect(screen.getByTestId('resource-icon')).toHaveTextContent('Pod');
  });

  it('uses the AL abbreviation for alerts', () => {
    render(<ResourceIcon kind="Alert" />);
    expect(screen.getByTestId('resource-icon')).toHaveTextContent('AL');
  });
});
