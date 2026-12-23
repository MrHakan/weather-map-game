/**
 * One palette for the canvas and the CSS. Colour on this chart always means something, the way
 * a forecaster's pencils do: red = warm front, low, danger; blue = cold front, high;
 * violet = occlusion; green = rain; yellow = fog. Everything else is ink on drafting film.
 */
export interface Theme {
  sea: string;
  land: string;
  shoal: string;
  coast: string;
  table: string;
  sheet: string;
  ink: string;
  soft: string;
  faint: string;
  onInk: string;
  red: string;
  blue: string;
  violet: string;
  green: string;
  yellow: string;
}

export const DAY: Theme = {
  sea: '#e4eef1',
  land: '#d0ddd2',
  shoal: '#f1f7f8',
  coast: '#6f8a8b',
  table: '#b9c9cb',
  sheet: '#f7fafa',
  ink: '#10222b',
  soft: '#47606a',
  faint: 'rgba(16, 34, 43, 0.16)',
  onInk: '#f7fafa',
  red: '#cc2936',
  blue: '#1a53c6',
  violet: '#7a3ab2',
  green: '#16804c',
  yellow: '#c99400',
};

export const NIGHT: Theme = {
  sea: '#0d1a21',
  land: '#1a2c31',
  shoal: '#13242b',
  coast: '#53706f',
  table: '#060d11',
  sheet: '#12222a',
  ink: '#d8e4e1',
  soft: '#93aaab',
  faint: 'rgba(216, 228, 225, 0.17)',
  onInk: '#0d1a21',
  red: '#ff7272',
  blue: '#78a9ff',
  violet: '#c592f5',
  green: '#55c98f',
  yellow: '#f0c84a',
};

export function applyTheme(t: Theme, root: HTMLElement): void {
  for (const [k, v] of Object.entries(t)) root.style.setProperty(`--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, v);
}
