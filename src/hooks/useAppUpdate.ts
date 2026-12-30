import { useCallback, useEffect, useState } from 'react';
import {
  applySwUpdate,
  checkForSwUpdate,
  getSwUpdateState,
  subscribeSwUpdate,
  type SwCheckResult,
  type SwUpdateState,
} from '../registerSW';

export interface AppUpdateController extends SwUpdateState {
  bannerDismissed: boolean;
  dismissBanner: () => void;
  applyUpdate: () => void;
  checkForUpdate: () => Promise<SwCheckResult>;
}

export function useAppUpdate(): AppUpdateController {
  const [swState, setSwState] = useState<SwUpdateState>(() => getSwUpdateState());
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => subscribeSwUpdate(setSwState), []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
  }, []);

  const applyUpdate = useCallback(() => {
    applySwUpdate();
  }, []);

  const checkForUpdate = useCallback(async () => {
    const result = await checkForSwUpdate();
    if (result === 'update-available') {
      setBannerDismissed(false);
    }
    return result;
  }, []);

  return {
    ...swState,
    bannerDismissed,
    dismissBanner,
    applyUpdate,
    checkForUpdate,
  };
}
