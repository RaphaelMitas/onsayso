export function* numbered(base: string, max: number) {
  yield base.slice(0, max);
  for (let count = 2; ; count += 1) yield `${base.slice(0, max - String(count).length)}${count}`;
}

export function firstFree(base: string, max: number, isTaken: (name: string) => boolean) {
  for (const name of numbered(base, max)) if (!isTaken(name)) return name;
  throw new Error(`There is no free name for ${base}.`);
}
