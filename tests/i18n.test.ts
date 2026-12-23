import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from '@babel/parser';
import en from '../src/i18n/en.json';
import tr from '../src/i18n/tr.json';
import { lookup } from '../src/i18n';
import { makeQuestion } from '../src/game/questions/make';
import { SKILLS } from '../src/game/questions/types';
import { COURSE } from '../src/game/course';

function keys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

function placeholders(s: string): string[] {
  return [...s.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort();
}

function get(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], obj);
}

const SRC = join(__dirname, '..', 'src');

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p, ext);
    return ext.test(f) ? [p] : [];
  });
}

describe('i18n', () => {
  it('tr.json and en.json have the same keys', () => {
    const a = keys(en).sort();
    const b = keys(tr).sort();
    expect(b.filter((k) => !a.includes(k))).toEqual([]);
    expect(a.filter((k) => !b.includes(k))).toEqual([]);
  });

  it('every string has the same placeholders in both languages and none is empty', () => {
    for (const k of keys(en)) {
      const e = get(en, k);
      const t = get(tr, k);
      expect(typeof e, k).toBe('string');
      expect((e as string).trim().length, k).toBeGreaterThan(0);
      expect((t as string).trim().length, k).toBeGreaterThan(0);
      expect(placeholders(t as string), k).toEqual(placeholders(e as string));
    }
  });

  it('every static t() key used in the code exists', () => {
    const all = new Set(keys(en));
    const prefixes = new Set(keys(en).flatMap((k) => k.split('.').map((_, i, arr) => arr.slice(0, i + 1).join('.'))));
    const missing: string[] = [];
    for (const f of files(SRC, /\.(tsx?|ts)$/)) {
      const code = readFileSync(f, 'utf8');
      for (const m of code.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) if (!all.has(m[1])) missing.push(`${relative(SRC, f)}: ${m[1]}`);
      // template keys like t(`fronts.${type}.name`): check the static head is a known prefix
      for (const m of code.matchAll(/\bt\(\s*`([a-zA-Z0-9_.]+)\.\$\{/g)) if (!prefixes.has(m[1])) missing.push(`${relative(SRC, f)}: ${m[1]}.*`);
    }
    expect(missing).toEqual([]);
  });

  it('every text a question or mission can show exists in both languages', () => {
    const missing = new Set<string>();
    const check = (x: unknown): void => {
      if (!x || typeof x !== 'object') return;
      const o = x as { key?: unknown; vars?: Record<string, unknown> };
      if (typeof o.key === 'string') {
        for (const lang of ['en', 'tr'] as const) {
          const text = lookup(lang, o.key);
          if (text === undefined) missing.add(`${lang}: ${o.key}`);
          else for (const p of placeholders(text)) if (!o.vars || !(p in o.vars)) missing.add(`${lang}: ${o.key} needs {{${p}}}`);
        }
        Object.values(o.vars ?? {}).forEach(check);
      }
    };
    for (const skill of SKILLS) {
      for (let seed = 1; seed <= 25; seed++) {
        const q = makeQuestion(skill, seed);
        [q.prompt, ...q.explain, ...(q.type === 'choice' ? q.options.map((o) => o.label) : [])].forEach(check);
      }
      check({ key: `skills.${skill}` });
    }
    for (const l of COURSE) {
      for (const k of ['title', 'short', 'src', 'f1', 'f2', 'f3']) check({ key: `course.${l.id}.${k}` });
      for (const s of l.steps) if (s.kind === 'task') for (const k of ['do', 'done']) check({ key: `course.${l.id}.${s.id}.${k}` });
    }
    expect([...missing]).toEqual([]);
  });
});

const TEXT_ATTRS = new Set(['title', 'aria-label', 'alt', 'placeholder', 'label']);
const LETTERS = /\p{L}/u;

describe('no hard-coded user text', () => {
  it('JSX contains no literal words; all text goes through i18n', () => {
    const found: string[] = [];
    for (const f of files(SRC, /\.tsx$/)) {
      const code = readFileSync(f, 'utf8');
      const ast = parse(code, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
      const walk = (node: unknown): void => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(walk);
          return;
        }
        const n = node as { type?: string; value?: unknown; name?: { name?: string }; loc?: { start: { line: number } } };
        if (n.type === 'JSXText' && typeof n.value === 'string' && LETTERS.test(n.value)) {
          found.push(`${relative(SRC, f)}:${n.loc?.start.line} ${JSON.stringify(n.value.trim())}`);
        }
        if (n.type === 'JSXAttribute' && n.name?.name && TEXT_ATTRS.has(n.name.name)) {
          const v = (n as { value?: { type?: string; value?: string } }).value;
          if (v?.type === 'StringLiteral' && LETTERS.test(v.value ?? '')) found.push(`${relative(SRC, f)}:${n.loc?.start.line} ${n.name.name}="${v.value}"`);
        }
        for (const [k, v] of Object.entries(node)) if (k !== 'loc' && k !== 'start' && k !== 'end') walk(v);
      };
      walk(ast.program);
    }
    expect(found).toEqual([]);
  });
});
