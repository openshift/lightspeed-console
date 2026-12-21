import * as React from 'react';
import { useOverlay } from '@openshift-console/dynamic-plugin-sdk';

import { useBoolean } from './useBoolean';
import Popover from '../components/Popover';

const usePopover = (): null => {
  const [isLaunched, , setLaunched] = useBoolean(false);

  const launchOverlay = useOverlay();

  React.useEffect(() => {
    if (!isLaunched && launchOverlay) {
      launchOverlay(Popover, {});
      setLaunched();
    }
  }, [isLaunched, launchOverlay, setLaunched]);

  return null;
};

export default usePopover;
