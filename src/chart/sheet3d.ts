/**
 * The chart as a sheet of film that takes the shape of the pressure: lows sag into bowls, highs
 * rise into hills. Plain WebGL2, no library. At bend 0 the sheet sits exactly on the flat chart,
 * so the chart on screen itself seems to bend.
 */
const VS = `#version 300 es
in vec2 p; in float z; in vec3 n;
uniform mat4 m; uniform float bend;
out vec2 uv; out vec3 nn;
uniform float aspect;
void main() {
  uv = vec2(p.x / aspect * .5 + .5, .5 - p.y * .5);
  nn = normalize(vec3(n.xy * bend, 1.));
  gl_Position = m * vec4(p, z * bend, 1.);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 uv; in vec3 nn; out vec4 o;
uniform sampler2D t; uniform float bend; uniform vec3 back;
void main() {
  vec3 c = texture(t, uv).rgb;
  float l = dot(normalize(nn), normalize(vec3(-.45, .55, .8)));
  float flat_ = .8 / length(vec3(.45, .55, .8));
  float k = mix(1., clamp(1. + (l - flat_) * .95, .62, 1.16), min(1., bend * 1.4));
  c *= k;
  if (!gl_FrontFacing) c = mix(back, c, .12) * .82;
  o = vec4(c, 1.);
}`;
const SVS = `#version 300 es
in vec2 p; uniform mat4 m; uniform float aspect; uniform float drop; out vec2 q;
void main() { q = p; gl_Position = m * vec4(p.x * (aspect + .5), p.y * 1.5, drop, 1.); }`;
const SFS = `#version 300 es
precision highp float;
in vec2 q; out vec4 o; uniform float aspect; uniform float a;
void main() {
  vec2 d = abs(vec2(q.x * (aspect + .5), q.y * 1.5)) - vec2(aspect - .06, .94);
  float r = length(max(d, 0.)) + min(max(d.x, d.y), 0.);
  o = vec4(0., 0., 0., a * smoothstep(.36, -.12, r));
}`;

type M4 = Float32Array;
const mul = (a: M4, b: M4): M4 => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const rotX = (a: number): M4 => new Float32Array([1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]);
const rotZ = (a: number): M4 => new Float32Array([Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const shift = (x: number, y: number, z: number): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);

const FOV = 0.62;
const GX = 150;

export class Sheet3D {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private shadow: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private svao: WebGLVertexArrayObject;
  private buf: WebGLBuffer;
  private tex: WebGLTexture;
  private count = 0;
  private raf = 0;
  private aspect = 1;
  /** 0 flat, 1 fully bent */
  private bend = 0;
  private goal = 1;
  yaw = -0.32;
  pitch = -0.95;
  zoom = 0.76;
  /** how far the sheet moves sideways to stay clear of a panel, as a share of the half width */
  aside = 0;
  back: [number, number, number] = [0.7, 0.78, 0.8];
  onFlat: (() => void) | null = null;

  static supported(): boolean {
    try {
      return !!document.createElement('canvas').getContext('webgl2');
    } catch {
      return false;
    }
  }

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    const program = (vs: string, fs: string) => {
      const p = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
      return p;
    };
    this.prog = program(VS, FS);
    this.shadow = program(SVS, SFS);
    this.vao = gl.createVertexArray()!;
    this.svao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    this.tex = gl.createTexture()!;
    gl.bindVertexArray(this.svao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(this.shadow, 'p');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  }

  /** `height(u, v)` in hPa relative to 1013 for u, v in 0..1 from the top-left corner. */
  update(chart: HTMLCanvasElement, height: (u: number, v: number) => number): void {
    const gl = this.gl;
    const W = chart.width;
    const H = chart.height;
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this.aspect = W / H;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, chart);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ani = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ani) gl.texParameterf(gl.TEXTURE_2D, ani.TEXTURE_MAX_ANISOTROPY_EXT, 4);

    const nx = Math.max(24, Math.round(GX * Math.min(1, this.aspect)));
    const ny = Math.max(24, Math.round(nx / this.aspect));
    const Z = 0.0085; // sheet units per hPa
    const zs = new Float32Array((nx + 1) * (ny + 1));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) zs[j * (nx + 1) + i] = height(i / nx, j / ny) * Z;
    const data = new Float32Array(nx * ny * 6 * 6);
    const sx = (2 * this.aspect) / nx;
    const sy = 2 / ny;
    let o = 0;
    const put = (i: number, j: number) => {
      const at = (a: number, b: number) => zs[Math.max(0, Math.min(ny, b)) * (nx + 1) + Math.max(0, Math.min(nx, a))];
      data[o++] = -this.aspect + i * sx;
      data[o++] = 1 - j * sy;
      data[o++] = at(i, j);
      data[o++] = -(at(i + 1, j) - at(i - 1, j)) / (2 * sx);
      data[o++] = (at(i, j + 1) - at(i, j - 1)) / (2 * sy);
      data[o++] = 1;
    };
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        put(i, j + 1);
        put(i + 1, j + 1);
        put(i, j);
        put(i, j);
        put(i + 1, j + 1);
        put(i + 1, j);
      }
    }
    this.count = nx * ny * 6;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    for (const [name, size, off] of [['p', 2, 0], ['z', 1, 8], ['n', 3, 12]] as const) {
      const loc = gl.getAttribLocation(this.prog, name);
      if (loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 24, off);
    }
    this.draw();
  }

  bendTo(goal: 0 | 1, instant = false): void {
    this.goal = goal;
    if (instant) this.bend = goal;
    cancelAnimationFrame(this.raf);
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const d = this.goal - this.bend;
      this.bend = Math.abs(d) < 0.002 ? this.goal : this.bend + d * (1 - Math.exp(-dt * 5.5));
      this.draw();
      if (this.bend !== this.goal) this.raf = requestAnimationFrame(step);
      else if (this.goal === 0) this.onFlat?.();
    };
    this.raf = requestAnimationFrame(step);
  }

  draw(): void {
    const gl = this.gl;
    if (!this.count) return;
    const b = this.bend;
    const f = 1 / Math.tan(FOV / 2);
    const near = 0.1;
    const far = 40;
    const proj = new Float32Array([f / this.aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
    const dist = f * (1 + b * (1 / this.zoom - 1));
    const base = mul(proj, mul(shift(0, b * 0.06, -dist), mul(rotX(this.pitch * b), rotZ(this.yaw * b))));
    // x' = x + aside · w in clip space
    const m = base.slice();
    for (let c = 0; c < 4; c++) m[c * 4] += this.aside * b * base[c * 4 + 3];
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (b > 0.01) {
      gl.useProgram(this.shadow);
      gl.bindVertexArray(this.svao);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.shadow, 'm'), false, m);
      gl.uniform1f(gl.getUniformLocation(this.shadow, 'aspect'), this.aspect);
      gl.uniform1f(gl.getUniformLocation(this.shadow, 'drop'), -0.36 * b);
      gl.uniform1f(gl.getUniformLocation(this.shadow, 'a'), 0.24 * b);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'm'), false, m);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'bend'), b);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'aspect'), this.aspect);
    gl.uniform3f(gl.getUniformLocation(this.prog, 'back'), ...this.back);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
  }

  orbit(dx: number, dy: number): void {
    this.yaw += dx * 0.006;
    this.pitch = Math.max(-1.42, Math.min(-0.15, this.pitch - dy * 0.005));
    this.draw();
  }

  scale(f: number): void {
    this.zoom = Math.max(0.5, Math.min(2.4, this.zoom * f));
    this.draw();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
