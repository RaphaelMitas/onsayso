const PLAIN_MINUS = /^-[\d\s.,%€$£]*$/;
const canRun = (value: string) => /^'*[=+\-@\t\r]/.test(value) && !PLAIN_MINUS.test(value);
const defused = (value: string) => (canRun(value) ? `'${value}` : value);
const quotedIf = (value: string, isUnclear: RegExp) =>
  isUnclear.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

export const csvOf = (rows: string[][]) =>
  rows.map((row) => row.map((cell) => quotedIf(defused(cell), /[",\r\n]/)).join(',')).join('\r\n');

export const cellsOf = (rows: string[][]) =>
  rows.map((row) => row.map((cell) => quotedIf(defused(cell), /^"|[\t\n]/)).join('\t')).join('\n');

export function downloadCsv(fileName: string, rows: string[][]) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${csvOf(rows)}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
