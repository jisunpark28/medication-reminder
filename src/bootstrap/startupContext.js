// Shares the result of useAppStartup with every screen. The root layout runs the
// hook once and provides the value; screens read it with useStartup().

import { createContext, useContext } from "react";

const StartupContext = createContext(null);

export const StartupProvider = StartupContext.Provider;

export function useStartup() {
  const value = useContext(StartupContext);
  if (value === null) {
    throw new Error("useStartup must be used inside the root layout");
  }
  return value;
}