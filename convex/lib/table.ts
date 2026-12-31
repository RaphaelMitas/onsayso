import { plural } from './describe';
import { fold, visibleLine } from './matching';

export type Table = { columns: string[]; rows: string[][] };
export type TableLimits = { rows: number; letters: number };

export const TABLE_LIMITS: TableLimits = { rows: 2000, letters: 1_000_000 };
export const MAX_CELL = 500;
export const MAX_NAME = 60;
export const MAX_PURPOSE = 120;
export const FIRST_LINES = 8;
const MAX_COLUMNS = 30;
const MAX_HEADING = 60;

const NUMBER = /^(?=\D*\d)[\d\s.,:%€$£+-]+$/;
export const EMAIL = /[^\s@]@[^\s@]+\.[^\s@]/;
export const PHONE = /^\+[1-9][\d\s()/.-]{7,}$/;

export const isNumber = (text: string) => NUMBER.test(text) && !PHONE.test(text);
const count = (total: number) => total.toLocaleString('en');
export const tidy = (cell: string) => cell.replace(/\r\n?/g, '\n').trim();
const withoutDefusing = (cell: string) => cell.replace(/^'(?='*[=+\-@\t])/, '');

function quotedAt(text: string, start: number) {
  if (text[start] !== '"') return null;
  let end = text.indexOf('"', start + 1);
  while (end !== -1 && text[end + 1] === '"') end = text.indexOf('"', end + 2);
  if (end === -1 || ![undefined, '\t', '\n'].includes(text[end + 1])) return null;
  const inside = text.slice(start + 1, end);
  return /[\t\n]|""/.test(inside) ? { value: inside.replaceAll('""', '"'), end: end + 1 } : null;
}

function plainAt(text: string, start: number) {
  let end = start;
  while (end < text.length && text[end] !== '\t' && text[end] !== '\n') end += 1;
  return { value: text.slice(start, end), end };
}

function linesOf(pasted: string) {
  const text = pasted.replace(/\r\n?/g, '\n');
  const lines: string[][] = [[]];
  let at = 0;
  while (at <= text.length) {
    const { value, end } = quotedAt(text, at) ?? plainAt(text, at);
    lines[lines.length - 1].push(withoutDefusing(value.trim()));
    if (text[end] === '\n') lines.push([]);
    at = end + 1;
  }
  return lines.filter((cells) => cells.some(Boolean));
}

function headingsFrom(cells: string[]) {
  const used = new Set<string>();
  return cells.map((cell, index) => {
    const base = visibleLine(visibleLine(cell).slice(0, MAX_HEADING - 4)) || `Column ${index + 1}`;
    let heading = base;
    for (let next = 2; used.has(fold(heading)); next += 1) heading = `${base} ${next}`;
    used.add(fold(heading));
    return heading;
  });
}

const filled = (line: string[]) => line.filter(Boolean).length;

function headingRowIn(lines: string[][], known: string[]) {
  const width = Math.max(0, ...lines.map(filled));
  const first = lines.slice(0, FIRST_LINES);
  const same = first.findIndex((line) => known.filter((heading) => line.includes(heading)).length * 2 > known.length);
  if (same !== -1) return same;
  const row = first.findIndex((line) => filled(line) * 2 > width);
  return row === -1 || lines[row].some((cell) => isNumber(cell) || EMAIL.test(cell)) ? null : row;
}

export function readTable(text: string, wanted?: number | null, known: string[] = []) {
  const lines = linesOf(text);
  const headingRow = wanted === undefined ? headingRowIn(lines, known) : wanted;
  const body = lines.slice(headingRow ?? 0);
  const width = Math.max(0, ...body.map((line) => line.length));
  const used = Array.from({ length: width }, (_, index) => index).filter((index) => body.some((line) => line[index]));
  const all = body.map((line) => used.map((index) => line[index] ?? ''));
  return {
    lines: lines.slice(0, FIRST_LINES).map((line) => line.filter(Boolean).join(', ')),
    headingRow,
    columns: headingsFrom(headingRow === null ? used.map(() => '') : (all[0] ?? [])),
    rows: headingRow === null ? all : all.slice(1),
  };
}

export function tableProblem({ columns, rows }: Table, limits = TABLE_LIMITS) {
  if (columns.length === 0 || rows.length === 0) return 'Copy the headings and at least one row below them.';
  if (rows.length > limits.rows) {
    return `That makes ${count(rows.length)} rows. The most is ${count(limits.rows)}.`;
  }
  if (columns.length > MAX_COLUMNS) {
    return `This table has ${columns.length} columns. The most is ${MAX_COLUMNS}, so copy only the ones people need.`;
  }
  const isOdd = rows.some((row) => row.length !== columns.length);
  const headings = new Set(columns.map(fold));
  if (isOdd || headings.size < columns.length || columns.some((name) => !name || name.length > MAX_HEADING)) {
    return 'The headings do not fit the rows.';
  }
  for (const row of rows) {
    const long = row.findIndex((cell) => cell.length > MAX_CELL);
    if (long === -1) continue;
    const name = row[namingIn({ columns, rows })].slice(0, MAX_HEADING);
    return `${columns[long]} of ${name}: a cell can have at most ${MAX_CELL} letters.`;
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

export const sizeWords = ({ columns, rows }: Table) =>
  `${plural(rows.length, 'row', 'rows')}, ${plural(columns.length, 'column', 'columns')}`;
