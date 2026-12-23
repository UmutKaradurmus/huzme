import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('/src/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function strip(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function layerOf(path: string): string {
  const rest = path.replace(/^\/src\//, '');
  return rest.includes('/') ? rest.split('/')[0] : rest.replace(/\.ts$/, '');
}

function resolve(from: string, spec: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const part of spec.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

const allowed: Record<string, readonly string[]> = {
  core: ['core'],
  contracts: ['core'],
  render: ['render', 'core', 'contracts'],
  audio: ['audio', 'core', 'contracts'],
  ui: ['ui', 'core', 'contracts'],
};

const core = Object.entries(sources)
  .filter(([file]) => file.startsWith('/src/core/'));

describe('architecture', () => {
  it('layers only import downwards', () => {
    expect(core.length).toBeGreaterThan(0);
    const bad: string[] = [];

    for (const [file, raw] of Object.entries(sources)) {
      const rule = allowed[layerOf(file)];
      // App owns input and coordinates the outer layers.
      if (!rule) continue;

      const imports = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;
      for (const match of strip(raw).matchAll(imports)) {
        const spec = match[1];
        const target = spec.startsWith('.')
          ? layerOf(resolve(file, spec) + (/\.\w+$/.test(spec) ? '' : '.ts'))
          : `package:${spec}`;

        if (!rule.includes(target)) bad.push(`${file} -> ${spec}`);
      }
    }

    expect(bad).toEqual([]);
  });

  it('core only uses exactly specified maths', () => {
    expect(core.length).toBeGreaterThan(0);
    const bad = core
      .filter(([, raw]) =>
        /\bMath\s*\.\s*(?!(?:sqrt|floor|ceil|round|trunc|abs|min|max|imul|PI|SQRT1_2|SQRT2)\b)\w+|\*\*/
          .test(strip(raw)),
      )
      .map(([file]) => file);

    expect(bad).toEqual([]);
  });

  it('core is free of DOM, clocks and Math.random', () => {
    expect(core.length).toBeGreaterThan(0);
    const bad = core
      .filter(([, raw]) =>
        /\b(?:window|document|performance)\s*\.|\bDate\s*\.\s*now\b|\bnew\s+Date\s*\(|\bMath\s*\.\s*random\b/
          .test(strip(raw)),
      )
      .map(([file]) => file);

    expect(bad).toEqual([]);
  });
});
