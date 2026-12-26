import { useSyncExternalStore } from 'react';

const never = () => () => {};

export function useIsHydrated() {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
