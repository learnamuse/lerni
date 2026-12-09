import React, { createContext, useContext } from 'react';

interface UiPrefsContextValue {
  hideExtraInfo: boolean;
}

const UiPrefsContext = createContext<UiPrefsContextValue>({
  hideExtraInfo: false,
});

export const UiPrefsProvider: React.FC<{
  hideExtraInfo?: boolean;
  children: React.ReactNode;
}> = ({ hideExtraInfo = false, children }) => {
  return (
    <UiPrefsContext.Provider value={{ hideExtraInfo }}>
      {children}
    </UiPrefsContext.Provider>
  );
};

export const useUiPrefs = (): UiPrefsContextValue => useContext(UiPrefsContext);
