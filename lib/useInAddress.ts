import { usePathname, useSearchParams } from 'next/navigation';

export function useInAddress(name: string, value: string) {
  const path = usePathname();
  const params = useSearchParams();
  const isThere = params.get(name) === value;
  const put = (shouldBeThere: boolean) => {
    const next = new URLSearchParams(params);
    if (shouldBeThere) next.set(name, value);
    else next.delete(name);
    const search = next.toString();
    window.history.replaceState(null, '', search ? `${path}?${search}` : path);
  };
  return [isThere, put] as const;
}
