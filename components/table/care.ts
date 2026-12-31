import { hasCardNumber, hasSecret, SECRET_KEY } from '@/convex/lib/mask';
import { fold } from '@/convex/lib/matching';
import type { Table } from '@/convex/lib/table';
import { EMAIL, MAX_CELL, PHONE } from '@/convex/lib/table';

const HEADINGS = [
  /iban|\bbic\b|\bbank|\bblz\b|konto(nummer|nr|inhaber)|tax[ -]?(id|number|code)|steuer[ -]?(id|nummer|nr|klasse|identifikation)|\bssn\b|social security|sozialversicherung|\bsv[ -]?(nummer|nr)|passport|ausweis/,
  /salar|\b(monats|jahres|brutto|netto|grund)?gehalt|vergutung|compensation|remuneration|verdienst|\bwages?\b|lohn|payroll|\bpay\b|entgelt|bonus/,
  /\bsick|krank(?!enh)|health|gesundheit|\bdiagnos(e|en|is|es)\b|disabilit|behinder|pregnan|schwanger|mutterschutz|medical|absence|fehl(tag|zeit)/,
  /notice period|kundigungsfrist|abmahnung|verwarnung|appraisal|beurteilung|performance (review|rating)|personal(nummer|nr|akte)|employee (id|number)|days off|urlaub|uberstunden|probezeit/,
  /birth|geburt|\bdob\b|\bage\b|\balter\b|religio|konfession|gender|geschlecht|marital|familienstand|nationalit|staatsangehorig/,
  /mail|phone|mobile|\bmobil|telefon|handy|(?<!\b(ip|mac|web)[ -]?)add?ress|anschrift|wohnort/,
];
const CELLS = [
  EMAIL,
  /\b(DE|AT|CH|LI|LU|NL|BE|FR|IT|ES|PT|PL|CZ|DK|SE|NO|FI|IE|GB)\d{2} ?([A-Z0-9]{4} ?){3,7}[A-Z0-9]{0,3}\b/,
  /burn-?out|depressi(on|v)|pregnan|schwanger|sick (note|leave)|krankgeschrieben|krankmeldung/i,
  /(final|written) warning|abmahnung|verwarnung|dismissal|kündigung/i,
];

const isMost = (cells: string[], isSo: (cell: string) => boolean) => cells.filter(isSo).length * 2 > cells.length;
const isCard = (cell: string) => cell.replace(/\D/g, '').length > 14 && hasCardNumber(cell);

export function careFor({ columns, rows }: Table) {
  return columns.map((column, index) => {
    const cells = rows.map((row) => row[index].slice(0, MAX_CELL)).filter(Boolean);
    return (
      [SECRET_KEY, ...HEADINGS].some((sign) => sign.test(fold(column))) ||
      cells.some((cell) => hasSecret(cell) || CELLS.some((sign) => sign.test(cell))) ||
      isMost(cells, (cell) => isCard(cell) || PHONE.test(cell))
    );
  });
}
