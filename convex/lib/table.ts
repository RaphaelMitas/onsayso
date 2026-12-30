import { plural } from './describe';
import { maskedText } from './mask';
import { fold } from './matching';

export type Table = { columns: string[]; rows: string[][] };
export type TableLimits = { rows: number; letters: number };

export const TABLE_LIMITS: TableLimits = { rows: 2000, letters: 1_000_000 };
export const MAX_CELL = 500;
const MAX_COLUMNS = 30;
const MAX_HEADING = 60;
const MAX_KEY = 40;

const NUMBER = /^[\d\s.,:%€$£+-]*\d[\d\s.,:%€$£+-]*$/;
const EMAIL = /^\S+@\S+\.\S+$/;
const PHONE = /^(\+|0)[\d\s()/.-]{6,}$/;
const ABOUT_PEOPLE =
  /mail|phone|mobile|telefon|handy|birth|geburt|home address|anschrift|salary|gehalt|wage|lohn|sick|krank|religion|gender|geschlecht/i;

export const isNumber = (text: string) => NUMBER.test(text) && !PHONE.test(text);
const count = (total: number) => total.toLocaleString('en');

function quotedAt(text: string, start: number, separator: string) {
  if (text[start] !== '"') return null;
  let end = text.indexOf('"', start + 1);
  while (end !== -1 && text[end + 1] === '"') end = text.indexOf('"', end + 2);
  if (end === -1 || ![undefined, separator, '\n'].includes(text[end + 1])) return null;
  return { value: text.slice(start + 1, end).replaceAll('""', '"'), end: end + 1 };
}

function plainAt(text: string, start: number, separator: string) {
  let end = start;
  while (end < text.length && text[end] !== separator && text[end] !== '\n') end += 1;
  return { value: text.slice(start, end), end };
}

function linesOf(text: string, separator: string) {
  const lines: string[][] = [[]];
  let at = 0;
  while (at <= text.length) {
    const { value, end } = quotedAt(text, at, separator) ?? plainAt(text, at, separator);
    lines[lines.length - 1].push(value.trim());
    if (text[end] === '\n') lines.push([]);
    at = end + 1;
  }
  return lines.filter((line) => line.some(Boolean));
}

function cellsIn(text: string) {
  const plain = text.replace(/\r\n?/g, '\n');
  if (plain.includes('\t')) return linesOf(plain, '\t');
  const readings = [';', ','].map((separator) => linesOf(plain, separator));
  const even = readings.filter(([first, ...rest]) => first?.length > 1 && rest.every((line) => line.length > 1));
  return even[0] ?? linesOf(plain, '\n');
}

function headingsFrom(cells: string[]) {
  const used = new Set<string>();
  return cells.map((cell, index) => {
    const base = cell.replace(/\s+/g, ' ').slice(0, MAX_HEADING - 4) || `Column ${index + 1}`;
    let heading = base;
    for (let next = 2; used.has(fold(heading)); next += 1) heading = `${base} ${next}`;
    used.add(fold(heading));
    return heading;
  });
}

const looksLikeHeadings = (first: string[]) =>
  first.filter(Boolean).length > first.length / 2 && !first.some(isNumber) && !first.some((cell) => EMAIL.test(cell));

export function readTable(text: string, withHeadings?: boolean): Table & { hasHeadings: boolean } {
  const lines = cellsIn(text);
  const width = Math.max(0, ...lines.map((line) => line.length));
  const used = Array.from({ length: width }, (_, index) => index).filter((index) => lines.some((line) => line[index]));
  const [first = [], ...rest] = lines.map((line) => used.map((index) => line[index] ?? ''));
  const hasHeadings = withHeadings ?? looksLikeHeadings(first);
  return {
    hasHeadings,
    columns: headingsFrom(hasHeadings ? first : first.map(() => '')),
    rows: hasHeadings ? rest : [first, ...rest].filter((row) => row.length > 0),
  };
}

export function tableProblem({ columns, rows }: Table, limits = TABLE_LIMITS) {
  if (columns.length === 0 || rows.length === 0) return 'Copy the headings and at least one row below them.';
  if (rows.length > limits.rows) {
    return `This table has ${count(rows.length)} rows. The most is ${count(limits.rows)}, so copy only the part people need.`;
  }
  if (columns.length > MAX_COLUMNS) {
    return `This table has ${columns.length} columns. The most is ${MAX_COLUMNS}, so copy only the ones people need.`;
  }
  const isOdd = rows.some((row) => row.length !== columns.length);
  const headings = new Set(columns.map(fold));
  if (isOdd || headings.size < columns.length || columns.some((name) => !name || name.length > MAX_HEADING)) {
    return 'The headings do not fit the rows.';
  }
  for (const [index, row] of rows.entries()) {
    const long = row.findIndex((cell) => cell.length > MAX_CELL);
    if (long !== -1) return `Row ${index + 1}, ${columns[long]}: a cell can have at most ${MAX_CELL} letters.`;
  }
  const letters = rows.reduce((total, row) => total + row.join('').length, 0);
  return letters > limits.letters ? 'This table is too big. Copy only the rows and columns people need.' : null;
}

export function namingIn({ columns, rows }: Table) {
  const names = columns.findIndex((_, index) => {
    const cells = rows.map((row) => fold(row[index]));
    return cells.every(Boolean) && !cells.every(isNumber) && new Set(cells).size === cells.length;
  });
  return Math.max(0, names);
}

export function keysFor(columns: string[]) {
  const used = new Set<string>();
  return columns.map((heading, index) => {
    const plain = fold(heading.replaceAll('ß', 'ss')).replace(/[^a-z0-9]+/g, '_');
    const base = plain.replace(/^_+|_+$/g, '').slice(0, MAX_KEY) || `column_${index + 1}`;
    let key = base;
    for (let next = 2; used.has(key); next += 1) key = `${base}_${next}`;
    used.add(key);
    return key;
  });
}

export function careFor({ columns, rows }: Table) {
  return columns.map((heading, index) => {
    const cells = rows.map((row) => row[index]).filter(Boolean);
    if (maskedText(`${heading}: x`) !== `${heading}: x` || cells.some((cell) => maskedText(cell) !== cell)) {
      return 'secret' as const;
    }
    const personal = cells.filter((cell) => EMAIL.test(cell) || PHONE.test(cell)).length;
    return ABOUT_PEOPLE.test(heading) || personal * 2 > cells.length ? ('people' as const) : null;
  });
}

export const sizeWords = ({ columns, rows }: Table) =>
  `${plural(rows.length, 'row', 'rows')}, ${plural(columns.length, 'column', 'columns')}`;

function named({ rows }: Table, naming: number) {
  const seen = new Map<string, number>();
  return new Map(
    rows.map((row) => {
      const name = row[naming];
      const nth = (seen.get(name) ?? 0) + 1;
      seen.set(name, nth);
      return [JSON.stringify([name, nth]), { name, row }];
    }),
  );
}

export function differences(before: Table & { naming: number }, after: Table) {
  const naming = after.columns.indexOf(before.columns[before.naming]);
  const old = named(before, before.naming);
  const next = named(after, naming === -1 ? namingIn(after) : naming);
  const shared = after.columns.filter((column) => before.columns.includes(column));
  return {
    changed: [...next].flatMap(([key, { name, row }]) => {
      const known = old.get(key);
      if (!known) return [];
      return shared.flatMap((column) => {
        const from = known.row[before.columns.indexOf(column)];
        const to = row[after.columns.indexOf(column)];
        return from === to ? [] : [{ name, column, from, to }];
      });
    }),
    added: [...next].filter(([key]) => !old.has(key)).map(([, { name }]) => name),
    gone: [...old].filter(([key]) => !next.has(key)).map(([, { name }]) => name),
    newColumns: after.columns.filter((column) => !shared.includes(column)),
    goneColumns: before.columns.filter((column) => !shared.includes(column)),
  };
}

export type Differences = ReturnType<typeof differences>;

export function differenceWords({ changed, added, gone, newColumns, goneColumns }: Differences) {
  return [
    changed.length > 0 && `${plural(changed.length, 'cell', 'cells')} changed`,
    added.length > 0 && `${plural(added.length, 'row', 'rows')} new`,
    gone.length > 0 && `${plural(gone.length, 'row', 'rows')} gone`,
    newColumns.length > 0 && `new: ${newColumns.join(', ')}`,
    goneColumns.length > 0 && `no longer there: ${goneColumns.join(', ')}`,
  ]
    .filter(Boolean)
    .join(', ');
}
