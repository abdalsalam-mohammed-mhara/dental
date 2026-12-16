import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { dict } from '../src/lib/i18n';

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.jsx?$/.test(e.name) ? [join(dir, e.name)] : []));

test('Arabic and English have the same keys', () => {
  expect(Object.keys(dict.ar).filter((k) => !(k in dict.en))).toEqual([]);
  expect(Object.keys(dict.en).filter((k) => !(k in dict.ar))).toEqual([]);
});

test('variables like {name} match in both languages', () => {
  const vars = (s) => [...new Set(String(s).match(/\{\w+\}/g) || [])].sort().join();
  expect(Object.keys(dict.ar).filter((k) => vars(dict.ar[k]) !== vars(dict.en[k]))).toEqual([]);
});

test('every text used in the code exists', () => {
  const missing = new Set();
  for (const file of files('src')) {
    for (const [, key] of readFileSync(file, 'utf8').matchAll(/\bt\('([a-z0-9_]+)'[,)]/gi)) if (!(key in dict.ar)) missing.add(`${file}: ${key}`);
  }
  expect([...missing]).toEqual([]);
});
