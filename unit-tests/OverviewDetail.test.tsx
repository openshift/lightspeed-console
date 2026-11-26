// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import packageJSON from '../package.json';
import OverviewDetail from '../src/components/OverviewDetail';

describe('OverviewDetail', () => {
  // The version is hard-coded in the component, so this catches it not being updated on release
  it('shows the plugin version from package.json', () => {
    const { container } = render(<OverviewDetail />);
    expect(container).toHaveTextContent(packageJSON.consolePlugin.version);
  });
});
