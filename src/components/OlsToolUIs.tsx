import * as React from 'react';
import { Map as ImmutableMap } from 'immutable';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Alert } from '@patternfly/react-core';
import { State } from '../redux-reducers';
import { useToolUIMapping } from '../hooks/useToolUIMapping';
import type { OlsToolUIComponent, Tool } from '../types';
import ErrorBoundary from './ErrorBoundary';

type OlsToolUIProps = {
  tool: Tool;
  toolUIComponent: OlsToolUIComponent;
};

const OlsToolUI: React.FC<OlsToolUIProps> = ({ tool, toolUIComponent: ToolComponent }) => (
  <ErrorBoundary>
    <ToolComponent tool={tool} />
  </ErrorBoundary>
);

type OlsToolUIsProps = {
  entryIndex: number;
};

const OlsToolUIs: React.FC<OlsToolUIsProps> = ({ entryIndex }) => {
  const { t } = useTranslation('plugin__lightspeed-console-plugin');
  const [toolUIMapping, mappingResolved] = useToolUIMapping();

  const toolsData: ImmutableMap<string, ImmutableMap<string, unknown>> = useSelector((s: State) =>
    s.plugins?.ols?.getIn(['chatHistory', entryIndex, 'tools']),
  );

  if (!toolsData) {
    return null;
  }

  // Successful tools carrying an olsToolUiID are kept even when the UI
  // component cannot be resolved: the console plugin providing the component
  // may not be present where the OpenShift Lightspeed console plugin runs, and
  // silently dropping the visualization leaves the user with an answer
  // describing something that never rendered.
  const olsToolsWithUI = toolsData
    .map((value) => {
      const tool = value.toJS() as Tool;
      const toolUIComponent = tool.olsToolUiID && toolUIMapping[tool.olsToolUiID];
      return { tool, toolUIComponent };
    })
    .filter(({ tool }) => tool.status !== 'error' && !!tool.olsToolUiID);

  return (
    <>
      {olsToolsWithUI
        .map(({ tool, toolUIComponent }, toolID) =>
          toolUIComponent ? (
            <OlsToolUI
              key={`ols-tool-ui-${toolID}`}
              tool={tool}
              toolUIComponent={toolUIComponent}
            />
          ) : mappingResolved ? (
            // The mapping is only authoritative once the console has resolved
            // the ols.tool-ui extensions; before that an unmatched ID means
            // "not yet known", not "unsupported".
            <Alert
              className="ols-plugin__alert"
              isInline
              key={`ols-tool-ui-unsupported-${toolID}`}
              title={t('The visualization is not available')}
              variant="info"
            />
          ) : null,
        )
        .valueSeq()}
    </>
  );
};

export default OlsToolUIs;
