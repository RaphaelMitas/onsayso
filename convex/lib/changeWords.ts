import type { Infer } from 'convex/values';
import type { Doc } from '../_generated/dataModel';
import type { actionCheck, usageVisibility } from '../schema';
import type { Level } from './access';
import { plural } from './describe';
import { wordsOfLimit } from './limitRule';

export type Rules = Pick<Doc<'actions'>, 'level' | 'check'>;
type Check = Infer<typeof actionCheck>;

const checkWords = {
  run: 'AI apps do it without asking',
  ask: 'ask the person first',
  always: 'always ask',
  people: 'people only, not AI apps',
  limit: 'the owner decides each time',
} satisfies Record<Check, string>;

const effectWords = { look: 'looks things up', change: 'changes things' } satisfies Record<Level, string>;

const visibilityWords = {
  admins: 'only admins',
  owners: 'admins and tool owners',
  everyone: 'everyone',
} satisfies Record<Infer<typeof usageVisibility>, string>;

const strictness = { run: 0, limit: 1, ask: 2, always: 3, people: 4 } satisfies Record<Check, number>;

export const isStricter = (next: Check, before: Check) => strictness[next] > strictness[before];

export function loosens(before: Rules, after: Rules) {
  if (before.check === 'limit' && (after.check === 'ask' || after.check === 'always')) return true;
  return isStricter(before.check, after.check) || (before.level === 'change' && after.level === 'look');
}

const quoted = (text: string) => (text ? `“${text}”` : 'empty');
const onOff = (on: boolean) => (on ? 'on' : 'off');
export const dayCount = (days: number) => plural(days, 'day', 'days');
export const listed = (items: string[]) => items.join(' and ') || 'none';

export function changed(what: string, before: string, after: string) {
  return before === after ? [] : [`${what}: ${before}, now ${after}`];
}

function checkOf(action: Doc<'actions'>) {
  const words = wordsOfLimit(action);
  return words ? `AI apps go ahead ${words}, above that the owner decides` : checkWords[action.check];
}

type ActionPart = Partial<Pick<Doc<'actions'>, 'title' | 'level' | 'check' | 'limit' | 'enabled'>>;

export function actionChanges(before: Doc<'actions'>, change: ActionPart) {
  const after = { ...before, ...change };
  return [
    ...changed('Name of an action', quoted(before.title), quoted(after.title)),
    ...changed(after.title, effectWords[before.level], effectWords[after.level]),
    ...changed(after.title, checkOf(before), checkOf(after)),
    ...changed(after.title, onOff(before.enabled), onOff(after.enabled)),
  ];
}

type ToolPart = Partial<Pick<Doc<'tools'>, 'name' | 'description' | 'allowGroups' | 'logInputs'>>;

export function toolChanges(before: Doc<'tools'>, change: ToolPart) {
  const after = { ...before, ...change };
  return [
    ...changed('Name', quoted(before.name), quoted(after.name)),
    ...changed('Description', quoted(before.description), quoted(after.description)),
    ...changed('Open to groups and everyone', onOff(before.allowGroups), onOff(after.allowGroups)),
    ...changed('Record what AI apps send', onOff(before.logInputs), onOff(after.logInputs)),
  ];
}

type SettingsPart = Pick<Doc<'settings'>, 'companyName' | 'emailDomains' | 'usageVisibility' | 'retentionDays'>;

export function settingsChanges(before: SettingsPart, change: Partial<SettingsPart>) {
  const after = { ...before, ...change };
  return [
    ...changed('Company name', quoted(before.companyName), quoted(after.companyName)),
    ...changed('Email domains', listed(before.emailDomains), listed(after.emailDomains)),
    ...changed(
      'Who sees usage numbers',
      visibilityWords[before.usageVisibility],
      visibilityWords[after.usageVisibility],
    ),
    ...changed('Activity is kept', dayCount(before.retentionDays), dayCount(after.retentionDays)),
  ];
}
