const MAX_SCHEMA = 20_000;

const isFields = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value);

export function schemaProblem(inputSchema: string) {
  if (inputSchema.length > MAX_SCHEMA) return 'is too long';
  const { type, properties = {} }: { type?: unknown; properties?: object } = JSON.parse(inputSchema) ?? {};
  if (type !== 'object' || !isFields(properties)) return 'must be an object';
  const isFitting = Object.values(properties).every((field) => typeof field === 'boolean' || isFields(field));
  return isFitting ? null : 'has a field that says nothing';
}
