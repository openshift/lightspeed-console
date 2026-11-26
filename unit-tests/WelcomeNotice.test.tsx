// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import WelcomeNotice from '../src/components/WelcomeNotice';

describe('WelcomeNotice', () => {
  it('welcomes the user', () => {
    render(<WelcomeNotice />);
    expect(screen.getByText('Welcome to OpenShift Lightspeed!')).toBeVisible();
    expect(screen.getByText(/This notice will disappear once you minimize the chat/)).toBeVisible();
  });
});
