/** Wind made visible: short ink streaks that drift with the surface wind and fade out. */
import { toMap, type Cam, type Size } from './camera';
import type { Field } from './field';
import { msToKt } from '../sim/units';

const CELL = 36; // px between wind samples

interface Dust {
  x: number;
  y: number;
  age: number;
  life: number;
}

export class Streaks {
  private raf = 0;
  private dust: Dust[] = [];
  private u = new Float32Array(0);
  private v = new Float32Array(0);
  private nx = 0;
  private ny = 0;
  private size: Size = { w: 0, h: 0 };
  private last = 0;
  private cam: Cam | null = null;
  color = '#000';
  strength = 1;

  constructor(private canvas: HTMLCanvasElement) {}

  /** New wind field or camera: resample. Old trails are wiped only when the camera moved. */
  set(field: Field, cam: Cam, size: Size, dpr: number): void {
    const c = this.canvas;
    const moved = cam !== this.cam;
    this.cam = cam;
    const W = Math.round(size.w * dpr);
    const H = Math.round(size.h * dpr);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    } else if (moved) c.getContext('2d')!.clearRect(0, 0, W, H);
    c.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.size = size;
    this.nx = Math.ceil(size.w / CELL) + 2;
    this.ny = Math.ceil(size.h / CELL) + 2;
    this.u = new Float32Array(this.nx * this.ny);
    this.v = new Float32Array(this.nx * this.ny);
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const [x, y] = toMap(cam, size, i * CELL, j * CELL);
        const w = field.wind(x, y);
        this.u[j * this.nx + i] = msToKt(w.u);
        this.v[j * this.nx + i] = msToKt(w.v);
      }
    }
    const n = Math.round(Math.min(620, Math.max(110, (size.w * size.h) / 2100)));
    while (this.dust.length < n) this.dust.push(this.born({ x: 0, y: 0, age: 0, life: 0 }, true));
    this.dust.length = n;
  }

  private born(d: Dust, anyAge = false): Dust {
    d.x = Math.random() * this.size.w;
    d.y = Math.random() * this.size.h;
    d.life = 1.6 + Math.random() * 2.4;
    d.age = anyAge ? Math.random() * d.life : 0;
    return d;
  }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.nx) this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const c = this.canvas;
    const g = c.getContext('2d')!;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.restore();
  }

  private frame(dt: number): void {
    const g = this.canvas.getContext('2d')!;
    const { w, h } = this.size;
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = `rgba(0,0,0,${Math.exp(-dt * 3.4)})`;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = this.color;
    g.lineCap = 'round';
    const bins: [Path2D, Path2D] = [new Path2D(), new Path2D()];
    for (const d of this.dust) {
      const fi = d.x / CELL;
      const fj = d.y / CELL;
      const i = Math.floor(fi);
      const j = Math.floor(fj);
      if (d.age > d.life || i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1 || d.x > w || d.y > h) {
        this.born(d);
        continue;
      }
      const tx = fi - i;
      const ty = fj - j;
      const n = j * this.nx + i;
      const lerp = (a: Float32Array) => (a[n] * (1 - tx) + a[n + 1] * tx) * (1 - ty) + (a[n + this.nx] * (1 - tx) + a[n + this.nx + 1] * tx) * ty;
      const u = lerp(this.u);
      const v = lerp(this.v);
      const kt = Math.hypot(u, v);
      // screen speed grows with the wind but stays readable in a storm
      const px = (14 + Math.min(70, kt) * 2.1) / Math.max(1, kt);
      const nxp = d.x + u * px * dt;
      const nyp = d.y - v * px * dt;
      const p = bins[kt > 26 ? 1 : 0];
      p.moveTo(d.x, d.y);
      p.lineTo(nxp, nyp);
      d.x = nxp;
      d.y = nyp;
      d.age += dt;
    }
    g.globalAlpha = 0.34 * this.strength;
    g.lineWidth = 1.2;
    g.stroke(bins[0]);
    g.globalAlpha = 0.58 * this.strength;
    g.lineWidth = 1.7;
    g.stroke(bins[1]);
    g.globalAlpha = 1;
  }
}
