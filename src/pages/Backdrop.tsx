import { useMemo, type ReactNode } from 'react';
import { Chart } from '../chart/Chart';
import { makeWorld, sceneAt } from '../game/world';
import { Rng } from '../sim/rng';
import { Panel, usePanel } from '../ui/parts';
import { useSceneProps } from '../ui/sceneProps';

/** A living chart behind menus and summaries. */
export function Backdrop({ seed, tag, children }: { seed: number; tag: ReactNode; children: ReactNode }) {
  const scene = useMemo(() => sceneAt(makeWorld(new Rng(seed), { vigor: [1, 1.2] })), [seed]);
  const props = useSceneProps(scene);
  const { ref, inset } = usePanel();
  const frame = useMemo(() => ({ points: [[scene.systems[0].x - 1300, scene.systems[0].y - 1300], [scene.systems[0].x + 1500, scene.systems[0].y + 900]] as [number, number][] }), [scene]);
  return (
    <div className="play">
      <Chart {...props} frame={frame} inset={inset} tools={false} />
      <Panel panelRef={ref} tag={tag}>
        {children}
      </Panel>
    </div>
  );
}
