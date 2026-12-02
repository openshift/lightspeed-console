import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import * as React from 'react';
import { vi } from 'vitest';

// Match the data-test attribute used in src/ and the e2e tests
configure({ testIdAttribute: 'data-test' });

const interpolate = (text: string, values?: Record<string, unknown>) =>
  text.replace(/{{(\w+)}}/g, (_, name) => String(values?.[name] ?? ''));

const interpolateChildren = (
  children: React.ReactNode,
  values?: Record<string, unknown>,
): React.ReactNode =>
  React.Children.map(children, (child) => {
    if (typeof child === 'string') {
      return interpolate(child, values);
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(child)) {
      return React.cloneElement(
        child,
        undefined,
        interpolateChildren(child.props.children, values),
      );
    }
    return child;
  });

// Like the real useTranslation(), this returns the same object on every render, so components with
// `t` in their effect dependencies don't rerun the effect on every render
const translation = {
  i18n: { changeLanguage: () => Promise.resolve(), language: 'en' },
  t: (key: string, options?: Record<string, unknown>) => interpolate(key, options),
};

// Echo the translation key and fill in {{placeholders}} instead of loading the locale files
vi.mock('react-i18next', () => ({
  Trans: ({ children, values }: { children: React.ReactNode; values?: Record<string, unknown> }) =>
    interpolateChildren(children, values),
  useTranslation: () => translation,
}));
