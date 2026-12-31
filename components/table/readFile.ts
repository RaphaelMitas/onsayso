const LEGACY_EXCEL = 'windows-1252';
const PRECISE = 15;

type Value = string | number | boolean | Date | null;

function shown(value: Value) {
  if (value instanceof Date) return value.toISOString().slice(0, 16).replace('T', ' ').replace(' 00:00', '');
  if (typeof value === 'number') return String(Number(value.toPrecision(PRECISE)));
  return String(value ?? '');
}

const quoted = (cell: string) => (/["\t\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

async function textOfWorkbook(file: File) {
  const { default: readWorkbook } = await import('read-excel-file/universal-single-thread');
  const sheets = await readWorkbook(file);
  const rows = sheets.find(({ data }) => data.length > 0)?.data ?? [];
  return rows.map((row) => row.map((value) => quoted(shown(value))).join('\t')).join('\n');
}

export async function textOf(file: File) {
  if (/\.xlsx$/i.test(file.name)) return await textOfWorkbook(file);
  const bytes = await file.arrayBuffer();
  const [first] = new Uint8Array(bytes);
  if (first === 0xff) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(LEGACY_EXCEL).decode(bytes);
  }
}

export const nameOfFile = (file: File) =>
  file.name
    .replace(/\.\w+$/, '')
    .replaceAll(/[_-]+/g, ' ')
    .trim();
