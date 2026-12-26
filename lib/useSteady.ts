import { useState } from 'react';

export function useSteady<T>(value: T | undefined) {
  const [shown, setShown] = useState(value);
  if (value !== undefined && value !== shown) setShown(value);
  return value ?? shown;
}
