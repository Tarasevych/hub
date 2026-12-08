// Kleine JSON-Schema-controle (draft 2020-12, alleen de sleutelwoorden die het manifestschema van Antigravity gebruikt):
// type, required, properties, additionalProperties (false of schema), items, maxItems, pattern, anyOf, oneOf.
// Geen externe pakketten (ajv staat niet in package.json). Geeft een lijst fouten met pad; leeg = geldig.
type S = Record<string, any>;
const typeKlopt = (t: string, v: unknown): boolean =>
  t === 'object' ? !!v && typeof v === 'object' && !Array.isArray(v) : t === 'array' ? Array.isArray(v) : t === 'string' ? typeof v === 'string'
  : t === 'boolean' ? typeof v === 'boolean' : t === 'number' ? typeof v === 'number' : t === 'integer' ? Number.isInteger(v) : true;

export function valideerSchema(schema: S, waarde: unknown, pad = ''): string[] {
  const f: string[] = [];
  const hier = pad || '(wortel)';
  if (schema.type && !typeKlopt(schema.type, waarde)) return [`${hier}: type ${schema.type} verwacht`];
  if (typeof waarde === 'string' && schema.pattern && !new RegExp(schema.pattern).test(waarde)) f.push(`${hier}: past niet bij ${schema.pattern}`);
  if (Array.isArray(waarde)) {
    if (typeof schema.maxItems === 'number' && waarde.length > schema.maxItems) f.push(`${hier}: meer dan ${schema.maxItems} items`);
    if (schema.items) waarde.forEach((x, i) => f.push(...valideerSchema(schema.items, x, `${pad}[${i}]`)));
  }
  if (waarde && typeof waarde === 'object' && !Array.isArray(waarde)) {
    const o = waarde as Record<string, unknown>;
    for (const r of schema.required ?? []) if (!(r in o)) f.push(`${hier}: ontbrekend veld ${r}`);
    const props: S = schema.properties ?? {};
    for (const [k, v] of Object.entries(o)) {
      const p = pad ? `${pad}.${k}` : k;
      if (k in props) f.push(...valideerSchema(props[k], v, p));
      else if (schema.additionalProperties === false) f.push(`${p}: veld niet toegestaan (additionalProperties: false)`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') f.push(...valideerSchema(schema.additionalProperties, v, p));
    }
  }
  if (schema.anyOf && !schema.anyOf.some((s: S) => valideerSchema(s, waarde, pad).length === 0)) f.push(`${hier}: voldoet aan geen enkele variant (anyOf)`);
  if (schema.oneOf && schema.oneOf.filter((s: S) => valideerSchema(s, waarde, pad).length === 0).length !== 1) f.push(`${hier}: moet aan precies één variant voldoen (oneOf)`);
  return f;
}
