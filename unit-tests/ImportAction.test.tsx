// @vitest-environment jsdom
import { useActiveNamespace } from '@openshift-console/dynamic-plugin-sdk';
import { fireEvent, screen } from '@testing-library/react';
import { useLocation, useNavigate } from 'react-router-dom-v5-compat';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ImportAction from '../src/components/ImportAction';
import { openOLS } from '../src/redux-actions';
import { click, renderWithStore } from './test-utils';

vi.mock('react-router-dom-v5-compat', () => ({ useLocation: vi.fn(), useNavigate: vi.fn() }));

const navigate = vi.fn();

const renderAction = ({ namespace = 'my-ns', pathname = '/k8s/ns/my-ns/pods' } = {}) => {
  vi.mocked(useActiveNamespace).mockReturnValue([namespace, vi.fn()]);
  vi.mocked(useLocation).mockReturnValue({ pathname } as ReturnType<typeof useLocation>);
  return renderWithStore(<ImportAction value="kind: Pod" />, { actions: [openOLS()] });
};

const clickImport = () => click(screen.getByRole('button', { name: 'Import to console' }));

describe('ImportAction', () => {
  beforeEach(() => {
    vi.mocked(useNavigate).mockReturnValue(navigate);
    window.SERVER_FLAGS = { releaseVersion: '4.22.0' };
  });

  afterEach(() => {
    navigate.mockReset();
  });

  [
    ['4.17.9', false],
    ['3.11.0', false],
    ['4.18.0', true],
    ['5.0.0', true],
    ['', true],
  ].forEach(([releaseVersion, isShown]) => {
    it(`${isShown ? 'shows' : 'hides'} the button for console version "${releaseVersion}"`, () => {
      window.SERVER_FLAGS = { releaseVersion: releaseVersion as string };
      renderAction();
      expect(screen.queryByRole('button', { name: 'Import to console' }) !== null).toBe(isShown);
    });
  });

  it('stores the code block to import, with a new ID each time', async () => {
    const { store } = renderAction();
    await clickImport();
    const firstCodeBlock = store.getState().plugins.ols.get('codeBlock');
    expect(firstCodeBlock).toEqual({
      id: expect.stringMatching(/^ImportCodeBlock_/),
      triggeredFrom: '/k8s/ns/my-ns/pods',
      value: 'kind: Pod',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    await clickImport();
    expect(store.getState().plugins.ols.get('codeBlock').id).not.toBe(firstCodeBlock.id);
  });

  it('asks for confirmation before leaving the current page', async () => {
    renderAction();
    await clickImport();
    expect(screen.getByText('Do you want to leave this page?')).toBeVisible();
    expect(navigate).not.toHaveBeenCalled();
  });

  [
    ['the active namespace', 'my-ns', '/k8s/ns/my-ns/import?ols=true'],
    ['all namespaces', '#ALL_NS#', '/k8s/all-namespaces/import?ols=true'],
  ].forEach(([description, namespace, url]) => {
    it(`opens the import YAML page for ${description} and closes OLS when the user leaves`, async () => {
      const { store } = renderAction({ namespace });
      await clickImport();
      fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
      expect(navigate).toHaveBeenCalledWith(url);
      expect(store.getState().plugins.ols.get('isOpen')).toBe(false);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('stays on the page when the user chooses to stay', async () => {
    const { store } = renderAction();
    await clickImport();
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(navigate).not.toHaveBeenCalled();
    expect(store.getState().plugins.ols.get('isOpen')).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('imports directly without confirmation when already on the import YAML page', async () => {
    renderAction({ pathname: '/k8s/ns/my-ns/import' });
    await clickImport();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(navigate).toHaveBeenCalledWith('/k8s/ns/my-ns/import?ols=true', { replace: true });
  });
});
