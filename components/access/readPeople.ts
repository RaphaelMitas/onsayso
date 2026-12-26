import { upperFirst } from '@/lib/words';

export type ReadPerson = { name: string; email: string; isGuessed: boolean };
export type ReadList = { people: ReadPerson[]; unclear: string[] };

const EMAIL = /[^\s@<>,;:"'()[\]]+@[^\s@<>,;:"'()[\]]+\.[^\s@<>,;:"'()[\]]+/g;
const HEADING = /^(first|last|full|given|family|sur)?\s*-?(name|e-?mail|vorname|nachname)(\s*address)?$/i;

const cellsIn = (text: string) =>
  text
    .replace(/<\s*>|\(\s*\)|\[\s*\]|mailto:/g, ' ')
    .split(/[\t;,|]/)
    .map((cell) => cell.replace(/["<>]/g, '').replace(/\s+/g, ' ').trim())
    .filter((cell) => /\p{L}/u.test(cell));

function nameFrom(text: string) {
  const isTable = /[\t;|]/.test(text);
  const [first = '', second, ...rest] = cellsIn(text);
  if (!second) return first;
  if (first.includes(' ') || rest.length > 0) return isTable ? `${first} ${second}` : first;
  return isTable ? `${first} ${second}` : `${second} ${first}`;
}

const nameOfAddress = (email: string) =>
  email
    .split('@')[0]
    .split(/[._-]+/)
    .filter((part) => /\p{L}/u.test(part))
    .map((part) => upperFirst(part.replace(/\d+$/, '')))
    .join(' ') || email;

function readLine(line: string): ReadPerson[] {
  const found = [...line.matchAll(EMAIL)];
  let from = 0;
  return found.map((match, index) => {
    const end = match.index + match[0].length;
    const before = line.slice(from, match.index);
    const after = found.length === 1 ? line.slice(end) : '';
    from = end;
    const name = nameFrom(before) || (index === 0 ? nameFrom(after) : '');
    const email = match[0].toLowerCase().replace(/\.$/, '');
    return { email, name: name || nameOfAddress(email), isGuessed: !name };
  });
}

export function readPeople(text: string): ReadList {
  const people = new Map<string, ReadPerson>();
  const unclear: string[] = [];
  for (const line of text.split(/\r?\n/).map((each) => each.trim())) {
    if (!line || cellsIn(line).every((cell) => HEADING.test(cell))) continue;
    const found = readLine(line);
    if (found.length === 0) unclear.push(line);
    for (const person of found) {
      const known = people.get(person.email);
      if (!known || (known.isGuessed && !person.isGuessed)) people.set(person.email, person);
    }
  }
  return { people: [...people.values()], unclear };
}
