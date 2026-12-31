import { hasCardNumber, hasSecret, SECRET_KEY } from '@/convex/lib/mask';
import { fold } from '@/convex/lib/matching';
import type { Table } from '@/convex/lib/table';
import { EMAIL, MAX_CELL, PHONE } from '@/convex/lib/table';

const NEVER = /(?!)/;

const signs = [
  {
    what: 'bank or tax details',
    heading:
      /iban|\bbic\b|\bbank|\bblz\b|konto(nummer|nr|inhaber)|tax[ -]?(id|number|code)|steuer[ -]?(id|nummer|nr|klasse|identifikation)|\bssn\b|social security|sozialversicherung|\bsv[ -]?(nummer|nr)|passport|ausweis/,
    cell: /\b(DE|AT|CH|LI|LU|NL|BE|FR|IT|ES|PT|PL|CZ|DK|SE|NO|FI|IE|GB)\d{2} ?([A-Z0-9]{4} ?){3,7}[A-Z0-9]{0,3}\b/,
  },
  {
    what: 'pay',
    heading:
      /salar|\b(monats|jahres|brutto|netto|grund)?gehalt|vergutung|compensation|remuneration|verdienst|\bwages?\b|lohn|payroll|\bpay\b|entgelt|bonus/,
    cell: NEVER,
  },
  {
    what: 'health',
    heading:
      /\bsick|krank(?!enh)|health|gesundheit|\bdiagnos(e|en|is|es)\b|disabilit|behinder|pregnan|schwanger|mutterschutz|medical|absence|fehl(tag|zeit)/,
    cell: /burn-?out|depressi(on|v)|pregnan|schwanger|sick (note|leave)|krankgeschrieben|krankmeldung/i,
  },
  {
    what: 'a staff file',
    heading:
      /notice period|kundigungsfrist|abmahnung|verwarnung|appraisal|beurteilung|performance (review|rating)|personal(nummer|nr|akte)|employee (id|number)|days off|urlaub|uberstunden|probezeit/,
    cell: /(final|written) warning|abmahnung|verwarnung|dismissal|kündigung/i,
  },
  {
    what: 'someone’s private life',
    heading:
      /birth|geburt|\bdob\b|\bage\b|\balter\b|religio|konfession|gender|geschlecht|marital|familienstand|nationalit|staatsangehorig/,
    cell: NEVER,
  },
  {
    what: 'contact details',
    heading: /mail|phone|mobile|\bmobil|telefon|handy|(?<!\b(ip|mac|web)[ -]?)add?ress|anschrift|wohnort/,
    cell: EMAIL,
  },
];

const isMost = (cells: string[], isSo: (cell: string) => boolean) => cells.filter(isSo).length * 2 > cells.length;
const isLongerThanEan = (cell: string) => cell.replace(/\D/g, '').length > 14;

export function careFor({ columns, rows }: Table) {
  return columns.map((column, index) => {
    const cells = rows.map((row) => row[index].slice(0, MAX_CELL)).filter(Boolean);
    const sign = signs.find(({ heading, cell }) => heading.test(fold(column)) || cells.some((each) => cell.test(each)));
    if (sign) return sign.what;
    const isCards = isMost(cells, (cell) => isLongerThanEan(cell) && hasCardNumber(cell));
    if (SECRET_KEY.test(column) || cells.some(hasSecret) || isCards) return 'passwords, keys or card numbers';
    return isMost(cells, (cell) => PHONE.test(cell)) ? 'contact details' : null;
  });
}
