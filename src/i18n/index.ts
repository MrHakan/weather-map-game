import { useCallback } from 'react';
import en from './en.json';
import tr from './tr.json';
import { useStore, type Lang } from '../game/store';

type Dict = { [k: string]: string | Dict };
const DICTS: Record<Lang, Dict> = { en, tr };

export type Vars = Record<string, string | number>;
export type T = (key: string, vars?: Vars) => string;

export function lookup(lang: Lang, key: string): string | undefined {
  let node: string | Dict | undefined = DICTS[lang];
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  return typeof node === 'string' ? node : undefined;
}

export function translate(lang: Lang, key: string, vars?: Vars): string {
  const text = lookup(lang, key) ?? lookup('en', key) ?? key;
  return vars ? text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

export function useT(): T {
  const lang = useStore((s) => s.lang);
  return useCallback<T>((key, vars) => translate(lang, key, vars), [lang]);
}

const syncLang = (lang: Lang) => {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.title = translate(lang, 'app.name');
};
syncLang(useStore.getState().lang);
useStore.subscribe((s, prev) => {
  if (s.lang !== prev.lang) syncLang(s.lang);
});
