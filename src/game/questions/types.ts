import type { Vec2 } from '../../sim/geo';
import type { Scene, Observation } from '../../sim/observe';
import type { StationStyle } from '../../chart/draw';

export const SKILLS = ['pressure', 'gradient', 'wind', 'ballot', 'station', 'front', 'motion', 'passage', 'draw', 'stage', 'weather', 'cloud'] as const;
export type Skill = (typeof SKILLS)[number];

/** A text key with its values; the interface turns numbers with units into text. */
export interface Text {
  key: string;
  vars?: Record<string, Value>;
}
/** plain values, a nested text, or a quantity to show in the player's units */
export type Value = string | number | Text | { kt: number } | { hpa: number; digits?: number } | { degC: number } | { ft: number } | { from: number } | { km: number };

export interface Mark {
  id: string;
  at: Vec2;
  label: string;
}

export interface QStation {
  id: string;
  obs: Observation;
  style?: StationStyle;
}

interface Base {
  id: string;
  skill: Skill;
  scene: Scene;
  /** map points the camera must show */
  view: Vec2[];
  minKm?: number;
  prompt: Text;
  /** why the answer is right; shown afterwards */
  explain: Text[];
  /** parts of the chart the question leaves out until it is answered */
  hide?: { isobars?: boolean; fronts?: boolean; centres?: boolean; wind?: boolean };
  /** this front is drawn as a plain dotted line until answered */
  blank?: string;
  highlight?: string;
  marks?: Mark[];
  stations?: QStation[];
}

export interface Choice {
  id: string;
  label: Text;
}

export interface ChoiceQ extends Base {
  type: 'choice';
  options: Choice[];
  answer: string;
  /** a large station plot beside the question */
  plot?: QStation;
  /** the options are marks on the chart: tapping one answers */
  onChart?: boolean;
}

/** Draw the direction the air moves at a point. Directions are chart bearings (clockwise from up). */
export interface ArrowQ extends Base {
  type: 'arrow';
  at: Vec2;
  land: boolean;
  /** accepted arc, chart bearings, clockwise from `from` to `to` */
  arc: { from: number; to: number };
  model: number;
}

/** Tap where the low must be, seen from a ship that only knows its own wind. */
export interface BearingQ extends Base {
  type: 'bearing';
  at: Vec2;
  target: Vec2;
  /** the direction that counts as right, chart bearing */
  bearing: number;
}

/** Draw the hidden front from the station reports. */
export interface DrawQ extends Base {
  type: 'draw';
  frontId: 'cold' | 'warm';
  truth: Vec2[];
}

export type Question = ChoiceQ | ArrowQ | BearingQ | DrawQ;
