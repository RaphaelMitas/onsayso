import { maskedText, SECRET_KEY } from '@/convex/lib/mask';
import { fold } from '@/convex/lib/matching';
import type { Table } from '@/convex/lib/table';
import { EMAIL, PHONE } from '@/convex/lib/table';

const NEVER = /(?!)/;

const signs = [
  {
    what: 'bank or tax details',
    heading:
      /iban|\bbic\b|\bbank|konto(nummer|inhaber)|tax (id|number)|steuer(id|nummer|klasse)|social security|sozialversicherung|passport/,
    cell: /\b[A-Z]{2}\d{2} ?([A-Z0-9]{4} ?){3,7}[A-Z0-9]{0,3}\b/,
  },
  { what: 'pay', heading: /salar|gehalt|\bwages?\b|lohn|payroll|\bpay\b|entgelt|bonus/, cell: NEVER },
  {
    what: 'health',
    heading: /sick|krank|health|gesundheit|diagnos|disabilit|behinder|pregnan|schwanger|medical|absence|fehltage/,
    cell: /burn-?out|pregnan|schwanger|sick (note|leave)|krankgeschrieben|krankmeldung|diagnos/i,
  },
  {
    what: 'a staff file',
    heading: /notice period|kundigungsfrist|abmahnung|appraisal|beurteilung/,
    cell: /(final|written) warning|abmahnung|dismissal|kündigung/i,
  },
  {
    what: 'someone’s private life',
    heading:
      /birth|geburt|\bdob\b|\bage\b|\balter\b|religio|konfession|gender|geschlecht|marital|familienstand|nationalit|home address|privatadresse|anschrift/,
    cell: NEVER,
  },
  { what: 'contact details', heading: /mail|phone|mobile|telefon|handy/, cell: EMAIL },
];

export function careFor({ columns, rows }: Table) {
  return columns.map((column, index) => {
    const cells = rows.map((row) => row[index]).filter(Boolean);
    const sign = signs.find(({ heading, cell }) => heading.test(fold(column)) || cells.some((each) => cell.test(each)));
    if (sign) return sign.what;
    if (SECRET_KEY.test(column) || cells.some((cell) => maskedText(cell) !== cell))
      return 'passwords, keys or card numbers';
    return cells.filter((cell) => PHONE.test(cell)).length * 2 > cells.length ? 'contact details' : null;
  });
}
