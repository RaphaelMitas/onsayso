import { useSyncExternalStore } from 'react';

const STEP = 10_000;

const roundedNow = () => Math.floor(Date.now() / STEP) * STEP;

function everyStep(notify: () => void) {
  const timer = setInterval(notify, STEP);
  return () => clearInterval(timer);
}

export function useNow() {
  return useSyncExternalStore(everyStep, roundedNow, () => 0);
}
