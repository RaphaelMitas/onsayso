import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/server/validators/cf-worker';
import type { JsonSchemaType } from '@modelcontextprotocol/server';

const MAX_INPUT = 100_000;

export type ActionInput = Record<string, unknown>;

export function readInput(input: string): ActionInput {
  const value: ActionInput = JSON.parse(input);
  return value;
}

export function readSchema(schema: string): JsonSchemaType & { properties?: Record<string, JsonSchemaType> } {
  return JSON.parse(schema);
}

export function inputProblem(schema: string, input: string) {
  if (input.length > MAX_INPUT) return 'This input is too long.';
  const checked = new CfWorkerJsonSchemaValidator().getValidator(readSchema(schema))(readInput(input));
  if (checked.valid) return null;
  const reason = (checked.errorMessage ?? '').split('; ').at(-1) ?? '';
  const [, field, detail] = /^#\/?([^:]*): (.*)$/.exec(reason) ?? [];
  if (!field) return detail ?? 'The input does not fit this action.';
  return detail === 'False boolean schema.' ? `There is no field "${field}".` : `Field "${field}": ${detail}`;
}

function humanise(name: string) {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const asText = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

export function fieldsOf(schema: string) {
  const { properties = {}, required = [] } = readSchema(schema);
  return Object.entries(properties).map(([name, { type, description }]) => ({
    name,
    label: humanise(name),
    hint: typeof description === 'string' ? description : '',
    isNumber: type === 'number' || type === 'integer',
    isRequired: Array.isArray(required) && required.includes(name),
  }));
}

export function factsOf(schema: string, input: ActionInput) {
  const known = Object.keys(readSchema(schema).properties ?? {}).filter((name) => Object.hasOwn(input, name));
  return [...new Set([...known, ...Object.keys(input)])].map((name) => ({
    label: humanise(name),
    value: asText(input[name]),
  }));
}

export function fillLabel(template: string, input: ActionInput) {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => (Object.hasOwn(input, name) ? asText(input[name]) : ''));
}
