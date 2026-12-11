import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Cloud, Clouds, Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { MAP_H, MAP_W, type Vec2 } from '../sim/geo';
import { BASE_P, GRID_NX, GRID_NY, gridRange, pressureAt, sampleGrid, type PressureSystem, type Trough } from '../sim/pressureField';
import { allIsobars } from '../sim/isobars';
import { FRONT_COLORS, motionDirection, placeSymbols, polylineLength, pointAt, symbolOutline, type Front } from '../sim/fronts';
import { LAND } from '../sim/land';

/** 1 scene unit = 1000 km. Height: 0.012 units per hPa away from 1013 (a metaphor, not a height). */
const KM = 1 / 1000;
const HEIGHT_PER_HPA = 0.012;
const TEX_W = 2048;
const TEX_H = Math.round((TEX_W * MAP_H) / MAP_W);

export interface Chart3DProps {
  systems: PressureSystem[];
  troughs?: Trough[];
  fronts?: Front[];
  showClouds?: boolean;
}

function heightAt(x: number, y: number, systems: PressureSystem[], troughs: Trough[]): number {
  return (pressureAt(x, y, systems, troughs) - BASE_P) * HEIGHT_PER_HPA;
}

/** Paint the chart (sea, land, isobars, fronts) onto a canvas used as the surface texture. */
function paintChart(systems: PressureSystem[], troughs: Trough[], fronts: Front[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TEX_W;
  c.height = TEX_H;
  const g = c.getContext('2d')!;
  const sx = (x: number) => ((x + MAP_W / 2) / MAP_W) * TEX_W;
  const sy = (screenY: number) => ((screenY + MAP_H / 2) / MAP_H) * TEX_H;
  g.fillStyle = '#dce9f2';
  g.fillRect(0, 0, TEX_W, TEX_H);
  g.fillStyle = '#efe8d4';
  g.strokeStyle = '#9c9480';
  g.lineWidth = 1.2;
  g.beginPath();
  for (const r of LAND) {
    g.moveTo(sx(r[0]), sy(r[1]));
    for (let i = 2; i < r.length; i += 2) g.lineTo(sx(r[i]), sy(r[i + 1]));
    g.closePath();
  }
  g.fill('evenodd');
  g.stroke();

  const grid = sampleGrid(systems, troughs);
  const [lo, hi] = gridRange(grid);
  g.strokeStyle = '#33404d';
  g.lineWidth = 2.2;
  for (const l of allIsobars(grid, lo, hi)) {
    g.beginPath();
    l.points.forEach(([x, y], i) => (i ? g.lineTo(sx(x), sy(-y)) : g.moveTo(sx(x), sy(-y))));
    if (l.closed) g.closePath();
    g.stroke();
  }

  const symbolKm = 90;
  for (const f of fronts) {
    g.lineWidth = 6;
    g.strokeStyle = f.type === 'stationary' ? FRONT_COLORS.cold : FRONT_COLORS[f.type];
    g.beginPath();
    f.points.forEach(([x, y], i) => (i ? g.lineTo(sx(x), sy(-y)) : g.moveTo(sx(x), sy(-y))));
    g.stroke();
    for (const s of placeSymbols(f, symbolKm * 3.2)) {
      g.fillStyle = s.color;
      g.beginPath();
      symbolOutline(s, symbolKm).forEach(([x, y], i) => (i ? g.lineTo(sx(x), sy(-y)) : g.moveTo(sx(x), sy(-y))));
      g.closePath();
      g.fill();
    }
  }
  return c;
}

function PressureSurface({ systems, troughs, fronts }: { systems: PressureSystem[]; troughs: Trough[]; fronts: Front[] }) {
  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(MAP_W * KM, MAP_H * KM, GRID_NX - 1, GRID_NY - 1);
    const grid = sampleGrid(systems, troughs);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, (grid.values[i] - BASE_P) * HEIGHT_PER_HPA);
    geo.computeVertexNormals();
    return geo;
  }, [systems, troughs]);
  const texture = useMemo(() => {
    const tex = new THREE.CanvasTexture(paintChart(systems, troughs, fronts));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }, [systems, troughs, fronts]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh geometry={geometry} rotation-x={-Math.PI / 2} receiveShadow={false}>
      <meshStandardMaterial map={texture} roughness={0.9} metalness={0} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** Soft cloud puff drawn on a canvas, so drei's Clouds needs no network texture. */
function puffDataUrl(): string {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    const x = 64 + Math.cos(i * 2.4) * 22 * (i % 3 === 0 ? 0 : 1);
    const y = 64 + Math.sin(i * 2.4) * 16 * (i % 3 === 0 ? 0 : 1);
    const r = 40 - (i % 3) * 6;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return c.toDataURL('image/png');
}

interface CloudSpec {
  key: string;
  pos: [number, number, number];
  bounds: [number, number, number];
  volume: number;
  segments: number;
  color: string;
  seed: number;
}

function cloudSpecs(systems: PressureSystem[], troughs: Trough[], fronts: Front[]): CloudSpec[] {
  const out: CloudSpec[] = [];
  const at = (x: number, y: number, lift: number): [number, number, number] => [
    x * KM,
    Math.max(0, heightAt(x, y, systems, troughs)) + lift,
    -y * KM,
  ];
  systems.forEach((s, i) => {
    if (s.kind !== 'L' || s.depth < 8) return;
    out.push({ key: `low-${s.id}`, pos: at(s.x, s.y, 0.35), bounds: [0.6, 0.12, 0.6], volume: 0.45, segments: 26, color: '#c9ced6', seed: i + 1 });
  });
  fronts.forEach((f, fi) => {
    const len = polylineLength(f.points);
    const [mx, my] = motionDirection(f);
    if (f.type === 'cold') {
      for (let s = 150; s < len; s += 320) {
        const p = pointAt(f.points, s).at;
        out.push({ key: `${f.id}-${s}`, pos: at(p[0] + mx * 60, p[1] + my * 60, 0.3), bounds: [0.12, 0.28, 0.12], volume: 0.24, segments: 10, color: '#b9c0ca', seed: fi * 31 + s });
      }
    } else if (f.type === 'warm') {
      for (let s = 150; s < len; s += 360) {
        const p = pointAt(f.points, s).at;
        out.push({ key: `${f.id}-${s}`, pos: at(p[0] + mx * 260, p[1] + my * 260, 0.32), bounds: [0.42, 0.05, 0.3], volume: 0.26, segments: 14, color: '#e2e6ea', seed: fi * 17 + s });
      }
    } else if (f.type === 'occluded') {
      for (let s = 120; s < len; s += 300) {
        const p: Vec2 = pointAt(f.points, s).at;
        out.push({ key: `${f.id}-${s}`, pos: at(p[0], p[1], 0.32), bounds: [0.25, 0.1, 0.25], volume: 0.26, segments: 12, color: '#d3d7de', seed: fi * 13 + s });
      }
    } else {
      for (let s = 200; s < len; s += 500) {
        const p = pointAt(f.points, s).at;
        out.push({ key: `${f.id}-${s}`, pos: at(p[0], p[1], 0.3), bounds: [0.3, 0.06, 0.2], volume: 0.2, segments: 10, color: '#e5e8ec', seed: fi * 7 + s });
      }
    }
  });
  return out;
}

function CloudLayer({ systems, troughs, fronts }: { systems: PressureSystem[]; troughs: Trough[]; fronts: Front[] }) {
  const tex = useMemo(() => puffDataUrl(), []);
  const specs = useMemo(() => cloudSpecs(systems, troughs, fronts), [systems, troughs, fronts]);
  return (
    <Clouds texture={tex} limit={400} material={THREE.MeshLambertMaterial}>
      {specs.map((c) => (
        <Cloud key={c.key} position={c.pos} bounds={c.bounds} volume={c.volume} segments={c.segments} color={c.color} seed={c.seed} speed={0.1} fade={10} growth={2} />
      ))}
    </Clouds>
  );
}

function CentreLabels({ systems, troughs }: { systems: PressureSystem[]; troughs: Trough[] }) {
  const { t } = useTranslation();
  return (
    <>
      {systems.map((s) => (
        <Html key={s.id} position={[s.x * KM, heightAt(s.x, s.y, systems, troughs) + 0.08, -s.y * KM]} center zIndexRange={[10, 0]}>
          <div className={`label3d ${s.kind === 'L' ? 'label3d-low' : 'label3d-high'}`}>
            <b>{t(s.kind === 'L' ? 'map.low' : 'map.high')}</b>
            <span>{Math.round(pressureAt(s.x, s.y, systems, troughs))}</span>
          </div>
        </Html>
      ))}
    </>
  );
}

/** Tilt from a top-down chart into the 3D view, like the classic 2D -> 3D reveal. */
function TiltRig() {
  const camera = useThree((s) => s.camera);
  const start = useRef<number | null>(null);
  const from = useMemo(() => new THREE.Vector3(0, 7.2, 0.01), []);
  const to = useMemo(() => new THREE.Vector3(0, 3.6, 4.6), []);
  const done = useRef(false);
  useFrame((state) => {
    if (done.current) return;
    if (start.current === null) start.current = state.clock.elapsedTime;
    const k = Math.min(1, (state.clock.elapsedTime - start.current) / 1.4);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    camera.position.lerpVectors(from, to, e);
    camera.lookAt(0, 0, 0);
    if (k >= 1) done.current = true;
  });
  return null;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function Chart3D({ systems, troughs = [], fronts = [], showClouds = true }: Chart3DProps) {
  const { t } = useTranslation();
  if (!webglAvailable()) return <div className="chart3d-fallback">{t('view.noWebgl')}</div>;
  return (
    <div className="chart3d" data-testid="chart3d">
      <Canvas camera={{ position: [0, 7.2, 0.01], fov: 45, near: 0.05, far: 60 }} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }}>
        <color attach="background" args={['#0f1b2b']} />
        <hemisphereLight args={['#ffffff', '#40506a', 1.4]} />
        <directionalLight position={[3, 6, 2]} intensity={1.6} />
        <PressureSurface systems={systems} troughs={troughs} fronts={fronts} />
        {showClouds && <CloudLayer systems={systems} troughs={troughs} fronts={fronts} />}
        <CentreLabels systems={systems} troughs={troughs} />
        <TiltRig />
        <OrbitControls enablePan={false} minDistance={2.5} maxDistance={9} maxPolarAngle={Math.PI / 2.2} target={[0, 0, 0]} />
      </Canvas>
      <p className="chart3d-note">{t('view.metaphor')}</p>
    </div>
  );
}
