import { useMemo } from 'react';
import { pressureAt } from '../sim/pressureField';
import type { Scene } from '../sim/observe';
import type { Centre } from '../chart/draw';
import { sceneField, type Field } from '../chart/field';

export function centresOf(sc: Scene): Centre[] {
  return sc.systems.filter((s) => !s.minor).map((s) => ({ id: s.id, kind: s.kind, at: [s.x, s.y], p: pressureAt(s.x, s.y, sc.systems, sc.troughs) }));
}

export function useSceneProps(sc: Scene): { field: Field; centres: Centre[]; fronts: Scene['fronts'] } {
  return useMemo(() => ({ field: sceneField(sc), centres: centresOf(sc), fronts: sc.fronts }), [sc]);
}
