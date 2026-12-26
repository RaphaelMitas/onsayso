import { firstName, orWords } from '@/lib/words';

export type Deciders = { decider: { name: string; standsInFor: string | null } | null; admins: string[] };

const adminNames = (admins: string[]) => (admins.length > 0 ? orWords(admins.slice(0, 2).map(firstName)) : 'an admin');

export const deciderName = ({ decider, admins }: Deciders) => (decider ? firstName(decider.name) : adminNames(admins));

export function decidesWords({ decider, admins }: Deciders, what = '') {
  if (!decider) return `An admin decides${what}${admins.length > 0 ? `: ${adminNames(admins)}` : ''}.`;
  const why = decider.standsInFor ? `, because ${firstName(decider.standsInFor)} is away` : '';
  return `${firstName(decider.name)} decides${what}${why}.`;
}

type Waiting = Deciders & { escalated: boolean };

export const HAS_QUESTION = 'You have a question to answer';

export const mailWords = (sendsMail: boolean) =>
  sendsMail
    ? 'You get an email with the answer. You also see it on every page here.'
    : 'There is no email. You see the answer on every page here.';

export function laterWords({ decider, admins, escalated }: Waiting) {
  if (!decider || admins.length === 0) return null;
  return escalated
    ? `${adminNames(admins)} can decide too, because this has waited for more than one working day.`
    : `If there is no answer after one working day, ${adminNames(admins)} can decide too.`;
}

export const waitWords = (request: Waiting, sendsMail: boolean) => [
  decidesWords(request),
  laterWords(request),
  mailWords(sendsMail),
];

export function listWords(requests: Waiting[], sendsMail: boolean) {
  const later = requests.filter(({ escalated }) => !escalated).map(laterWords);
  return [later.find(Boolean), mailWords(sendsMail)].filter(Boolean).join(' ');
}
