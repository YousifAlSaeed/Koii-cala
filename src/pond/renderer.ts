import type { PondLook, PondQuality } from '../core/types';
import type { Daylight } from './daylight';
import { Garden, MAX_FIREFLIES, MAX_LOTUS, MAX_PADS, MAX_PETALS, type Floater } from './garden';
import { MAX_KOI, VARIETIES, type Koi, type School } from './school';
import { seeded } from './random';
import { paintBank, paintPlants } from './art';
import * as glsl from './shaders';

const DPR_CAP: Record<PondQuality, number> = { eco: 1, balanced: 1.25, high: 1.5 };
const RIPPLE_CELL: Record<PondQuality, number> = { eco: 0.0105, balanced: 0.0085, high: 0.0075 };
const RIPPLE_SPEED = 0.3; // world units per second
const STEP = 1 / 60;
const MAX_DROPS = 10;
const MAX_FLOATERS = MAX_PADS + MAX_LOTUS + MAX_PETALS;
const SKIN_W = 512;
const SKIN_H = 128;
const PLANT_CELL = 320;

/** Fin tint per variety, same order as VARIETIES. */
const FINS: Record<(typeof VARIETIES)[number], [number, number, number]> = {
  kohaku: [0.86, 0.8, 0.74], showa: [0.36, 0.35, 0.36], yamabuki: [0.95, 0.66, 0.2], sanke: [0.84, 0.8, 0.76],
  asagi: [0.72, 0.36, 0.2], tancho: [0.88, 0.86, 0.82], hariwake: [0.88, 0.82, 0.66], chagoi: [0.42, 0.3, 0.15],
  platinum: [0.84, 0.86, 0.86], kujaku: [0.86, 0.6, 0.4],
};

interface Program {
  id: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}
interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

export class PondRenderer {
  /** Visible pond in world units. The short side is about 1. */
  worldW = 2.8;
  worldH = 1;
  private gl: WebGL2RenderingContext;
  private programs: Program[] = [];
  private textures = new Set<WebGLTexture>();
  private fbos = new Set<WebGLFramebuffer>();
  private buffers: WebGLBuffer[] = [];
  private vaos: WebGLVertexArrayObject[] = [];
  private hasRipples: boolean;

  private ripple!: Program;
  private bedDraw!: Program;
  private koi!: Program;
  private koiShadow!: Program;
  private plant!: Program;
  private plantShadow!: Program;
  private surface!: Program;
  private firefly!: Program;

  private noiseTex!: WebGLTexture;
  private causticTex!: WebGLTexture;
  private skinTex!: WebGLTexture;
  private plantTex!: WebGLTexture;
  private bed?: Target;
  private bank?: Target;
  private bedW = 1;
  private bedH = 1;
  private under?: Target;
  private shadow?: Target;
  private heights: Target[] = [];
  private front = 0;
  private rippleSpeed = 0.3;
  private owed = 0;

  private emptyVao!: WebGLVertexArrayObject;
  private koiVao!: WebGLVertexArrayObject;
  private koiIndexCount = 0;
  private plantVao!: WebGLVertexArrayObject;
  private plantBuf!: WebGLBuffer;
  private flyVao!: WebGLVertexArrayObject;
  private flyBuf!: WebGLBuffer;
  private lightBuf!: WebGLBuffer;

  // Reused every frame.
  private light = new Float32Array(28);
  private plantData = new Float32Array(MAX_FLOATERS * 8);
  private flyData = new Float32Array(MAX_FIREFLIES * 4);
  private flySeeds: Float32Array;
  private segments = new Float32Array(MAX_DROPS * 4);
  private pushes = new Float32Array(MAX_DROPS * 2);
  private drops = 0;
  private order: Koi[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.hasRipples = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const rnd = seeded(5);
    this.flySeeds = Float32Array.from({ length: MAX_FIREFLIES * 3 }, rnd);
    this.build();
  }

  // ------------------------------------------------------------ setup

  private build() {
    const gl = this.gl;
    this.emptyVao = this.vao();
    this.buildKoiMesh();
    this.buildInstances();
    this.lightBuf = this.buffer(gl.UNIFORM_BUFFER, this.light.byteLength);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.lightBuf);

    const full = glsl.FULLSCREEN_VS;
    // Compile everything before the first link check, so the driver can work in parallel.
    const sources = [
      [full, glsl.RIPPLE_FS], [full, glsl.BED_DRAW_FS], [glsl.KOI_VS, glsl.KOI_FS],
      [glsl.KOI_SHADOW_VS, glsl.KOI_SHADOW_FS], [glsl.PLANT_VS, glsl.PLANT_FS],
      [glsl.PLANT_SHADOW_VS, glsl.PLANT_SHADOW_FS], [full, glsl.SURFACE_FS], [glsl.FIREFLY_VS, glsl.FIREFLY_FS],
      [full, glsl.NOISE_TILE_FS], [glsl.CAUSTICS_VS, glsl.CAUSTICS_FS], [full, glsl.SKIN_FS],
      [full, glsl.BED_FS], [full, glsl.BANK_FS],
    ];
    const linked = sources.map(([vs, fs]) => this.link(vs, fs));
    this.programs = linked.map((id) => this.reflect(id));
    [this.ripple, this.bedDraw, this.koi, this.koiShadow, this.plant, this.plantShadow, this.surface, this.firefly] =
      this.programs;
    this.bake();
  }

  private link(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const program = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader); // freed together with the program
    }
    gl.linkProgram(program);
    return program;
  }

  private reflect(id: WebGLProgram): Program {
    const gl = this.gl;
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = gl.getAttachedShaders(id)!.map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`Pond shader failed: ${gl.getProgramInfoLog(id)}\n${logs}`);
    }
    const u: Program['u'] = {};
    const n = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(id, i)!.name;
      u[name.replace('[0]', '')] = gl.getUniformLocation(id, name);
    }
    const block = gl.getUniformBlockIndex(id, 'Light');
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(id, block, 0);
    return { id, u };
  }

  private vao(): WebGLVertexArrayObject {
    const v = this.gl.createVertexArray()!;
    this.vaos.push(v);
    this.gl.bindVertexArray(v);
    return v;
  }

  private buffer(target: number, data: number | AllowSharedBufferSource): WebGLBuffer {
    const gl = this.gl;
    const b = gl.createBuffer()!;
    this.buffers.push(b);
    gl.bindBuffer(target, b);
    if (typeof data === 'number') gl.bufferData(target, data, gl.DYNAMIC_DRAW);
    else gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }

  private buildKoiMesh() {
    const gl = this.gl;
    const verts: number[] = [];
    const index: number[] = [];
    // A grid of quads for one part; `width` gives the 4th attribute along the part.
    const grid = (part: number, along: number, across: number, width: (s: number) => number, curve = 1) => {
      const base = verts.length / 4;
      for (let i = 0; i <= along; i++) {
        const s = (i / along) ** curve;
        for (let j = 0; j <= across; j++) verts.push(part, s, (j / across) * 2 - 1, width(s));
      }
      for (let i = 0; i < along; i++) {
        for (let j = 0; j < across; j++) {
          const a = base + i * (across + 1) + j;
          const b = a + across + 1;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    };
    for (const side of [-1, 1]) {
      grid(3, 5, 6, () => side);
      grid(4, 3, 4, () => side);
    }
    grid(1, 10, 6, () => 0);
    grid(0, 34, 2, bodyWidth, 1.35);
    grid(2, 8, 1, () => 0);
    this.koiIndexCount = index.length;

    this.koiVao = this.vao();
    this.buffer(gl.ARRAY_BUFFER, new Float32Array(verts));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    this.buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index));
  }

  private buildInstances() {
    const gl = this.gl;
    this.plantVao = this.vao();
    this.buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.plantBuf = this.buffer(gl.ARRAY_BUFFER, this.plantData.byteLength);
    for (const loc of [1, 2]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, (loc - 1) * 16);
      gl.vertexAttribDivisor(loc, 1);
    }
    this.flyVao = this.vao();
    this.flyBuf = this.buffer(gl.ARRAY_BUFFER, this.flyData.byteLength);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  }

  private target(w: number, h: number, format: number, wrap: number, mips = false): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    const fbo = gl.createFramebuffer()!;
    this.textures.add(tex);
    this.fbos.add(fbo);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h };
  }

  private free(t: Target | undefined, keepTexture = false) {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fbo);
    this.fbos.delete(t.fbo);
    if (keepTexture) return;
    this.gl.deleteTexture(t.tex);
    this.textures.delete(t.tex);
  }

  /** Draws the detailed artwork once; frames only sample it. */
  private bake() {
    const gl = this.gl;
    const [noise, caustics, skin] = this.programs.slice(8);
    const finish = (t: Target) => {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.free(t, true);
      return t.tex;
    };
    gl.bindVertexArray(this.emptyVao);
    gl.disable(gl.BLEND);

    let t = this.target(512, 512, gl.RGBA8, gl.REPEAT, true);
    gl.useProgram(noise.id);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.noiseTex = finish(t);

    t = this.target(512, 512, gl.RGBA8, gl.REPEAT, true);
    gl.useProgram(caustics.id);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, 220 * 220 * 6);
    gl.disable(gl.BLEND);
    this.causticTex = finish(t);

    t = this.target(SKIN_W, SKIN_H * MAX_KOI, gl.RGBA8, gl.CLAMP_TO_EDGE, true);
    this.skinTex = t.tex;
    this.skinTarget = t;
    this.skinProgram = skin;

    t = this.target(PLANT_CELL * 6, PLANT_CELL * 2, gl.RGBA8, gl.CLAMP_TO_EDGE, true);
    this.upload(t.tex, paintPlants(PLANT_CELL));
    this.plantTex = finish(t);
  }

  private upload(tex: WebGLTexture, art: HTMLCanvasElement) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, art);
  }

  private skinTarget!: Target;
  private skinProgram!: Program;
  private skinsBaked = 0;

  private bakeSkins(koi: Koi[]) {
    if (koi.length <= this.skinsBaked) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skinTarget.fbo);
    gl.bindVertexArray(this.emptyVao);
    gl.disable(gl.BLEND);
    gl.useProgram(this.skinProgram.id);
    for (; this.skinsBaked < koi.length; this.skinsBaked++) {
      const k = koi[this.skinsBaked];
      gl.viewport(0, SKIN_H * this.skinsBaked, SKIN_W, SKIN_H);
      gl.uniform1i(this.skinProgram.u.uKind, k.variety);
      gl.uniform1f(this.skinProgram.u.uSeed, k.seed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.skinTex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** @returns true when the visible world changed shape */
  resize(cssW: number, cssH: number, quality: PondQuality): boolean {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP[quality]);
    const w = Math.max(2, Math.round(cssW * dpr));
    const h = Math.max(2, Math.round(cssH * dpr));
    const aspect = w / h;
    this.worldW = aspect >= 1.6 ? aspect : 1.6;
    this.worldH = aspect >= 1.6 ? 1 : 1.6 / aspect;
    const changed = this.under?.w !== w || this.under.h !== h;
    if (changed) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.free(this.under);
      this.under = this.target(w, h, gl.RGBA8, gl.CLAMP_TO_EDGE);
      this.free(this.shadow);
      this.shadow = this.target(Math.ceil(w / 4), Math.ceil(h / 4), gl.RG8, gl.CLAMP_TO_EDGE);
    }

    // Quality changes this even when the canvas size stays the same.
    const cell = Math.max(RIPPLE_CELL[quality], Math.max(this.worldW, this.worldH) / 512);
    const rw = Math.round(this.worldW / cell);
    const rh = Math.round(this.worldH / cell);
    if (this.heights[0]?.w !== rw || this.heights[0].h !== rh) {
      this.heights.forEach((t) => this.free(t));
      const format = this.hasRipples ? gl.RG16F : gl.RG8;
      this.heights = [0, 1].map(() => this.target(rw, rh, format, gl.CLAMP_TO_EDGE));
    }
    // Slowed to 75%. The step uses speed squared, and RIPPLE_FS and the pushes in pond.ts are tuned to match.
    this.rippleSpeed = Math.min(0.48, ((RIPPLE_SPEED * STEP) / cell) ** 2) * 0.75 ** 2;
    return changed;
  }

  /** Slow enough to wait until a resize has settled; until then the old bed is mirrored outwards. */
  bakeBed() {
    const gl = this.gl;
    if (!this.under) return; // the panel has no size yet
    const { w, h } = this.under;
    if (this.bed?.w === w && this.bed.h === h) return;
    this.free(this.bed);
    this.bed = this.target(w, h, gl.RGBA8, gl.MIRRORED_REPEAT);
    this.bedW = this.worldW;
    this.bedH = this.worldH;
    const p = this.programs[11];
    gl.disable(gl.BLEND);
    gl.useProgram(p.id);
    gl.uniform2f(p.u.uSize, this.bedW, this.bedH);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    this.free(this.bank);
    this.bank = this.target(w, h, gl.RGBA8, gl.CLAMP_TO_EDGE);
    this.upload(this.bank.tex, paintBank(w, h, h / this.worldH));
  }

  // ------------------------------------------------------------ frame

  /** Push the water along a line. Height is in world units; a click is about 0.02. */
  disturb(ax: number, ay: number, bx: number, by: number, radius: number, height: number) {
    if (this.drops >= MAX_DROPS) return;
    const i = this.drops++;
    this.segments[i * 4] = ax;
    this.segments[i * 4 + 1] = ay;
    this.segments[i * 4 + 2] = bx;
    this.segments[i * 4 + 3] = by;
    this.pushes[i * 2] = radius;
    this.pushes[i * 2 + 1] = height;
  }

  draw(dt: number, time: number, calm: number, look: PondLook, sky: Daylight, school: School, garden: Garden) {
    const gl = this.gl;
    if (!this.under || !this.bed || !this.shadow) return;
    this.bakeSkins(school.koi);
    this.writeLight(time, look.clarity, sky);
    this.stepRipples(dt);
    const floaters = this.writeFloaters(garden);

    // 1. Shadows
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo);
    gl.viewport(0, 0, this.shadow.w, this.shadow.h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.plantShadow.id);
    gl.bindVertexArray(this.plantVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, floaters);
    this.sortByDepth(school.koi);
    gl.useProgram(this.koiShadow.id);
    this.drawKoi(this.koiShadow, school.koi, 1);
    gl.blendEquation(gl.FUNC_ADD);

    // 2. Everything under water
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.under.fbo);
    gl.viewport(0, 0, this.under.w, this.under.h);
    gl.disable(gl.BLEND);
    let p = this.bedDraw;
    gl.useProgram(p.id);
    this.bind(p, 'uBed', 0, this.bed.tex);
    this.bind(p, 'uNoise', 1, this.noiseTex);
    this.bind(p, 'uCaustics', 2, this.causticTex);
    this.bind(p, 'uShadow', 3, this.shadow.tex);
    gl.uniform2f(p.u.uBedSize, this.bedW, this.bedH);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    p = this.koi;
    gl.useProgram(p.id);
    this.bind(p, 'uSkins', 0, this.skinTex);
    this.bind(p, 'uCaustics', 2, this.causticTex);
    this.bind(p, 'uShadow', 3, this.shadow.tex);
    this.drawKoi(p, school.koi, 0);
    gl.disable(gl.BLEND);

    // 3. The surface, then what rests on it
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    p = this.surface;
    gl.useProgram(p.id);
    this.bind(p, 'uUnder', 0, this.under.tex);
    this.bind(p, 'uNoise', 1, this.noiseTex);
    this.bind(p, 'uHeight', 2, this.heights[this.front].tex);
    this.bind(p, 'uShadow', 3, this.shadow.tex);
    gl.uniform1f(p.u.uCalm, calm);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    p = this.plant;
    gl.useProgram(p.id);
    this.bind(p, 'uPlants', 0, this.plantTex);
    this.bind(p, 'uHeight', 2, this.heights[this.front].tex);
    gl.bindVertexArray(this.plantVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, floaters);
    if (this.bank) {
      p = this.programs[12];
      gl.useProgram(p.id);
      this.bind(p, 'uBank', 0, this.bank.tex);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    this.drawFireflies(time, look.fireflies, sky.night);
  }

  private bind(p: Program, name: string, unit: number, tex: WebGLTexture) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(p.u[name], unit);
  }

  private writeLight(time: number, clarity: number, d: Daylight) {
    const l = this.light;
    l[0] = this.worldW; l[1] = this.worldH; l[2] = time % glsl.TIME_LOOP; l[3] = clarity;
    l.set(d.lightDir, 4); l[7] = d.night;
    l.set(d.key, 8); l[11] = d.moon;
    l.set(d.ambient, 12);
    l.set(d.sky, 16);
    l.set(d.glow, 20);
    l[24] = d.disc[0]; l[25] = d.disc[1];
    // The lantern mirrors near the upper right corner, whatever the shape of the pond.
    l[26] = (this.worldW * 0.37) / 2.1; l[27] = (this.worldH * 0.34) / 2.1;
    const gl = this.gl;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.lightBuf);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, l);
  }

  private stepRipples(dt: number) {
    const gl = this.gl;
    if (!this.hasRipples) {
      this.drops = 0;
      return;
    }
    this.owed = Math.min(this.owed + dt / STEP, 5);
    if (this.owed < 1) return;
    const p = this.ripple;
    gl.disable(gl.BLEND);
    gl.useProgram(p.id);
    gl.bindVertexArray(this.emptyVao);
    gl.viewport(0, 0, this.heights[0].w, this.heights[0].h);
    gl.uniform2f(p.u.uWorldSize, this.worldW, this.worldH);
    gl.uniform1f(p.u.uSpeed, this.rippleSpeed);
    gl.uniform4fv(p.u.uSegment, this.segments);
    gl.uniform2fv(p.u.uPush, this.pushes);
    for (; this.owed >= 1; this.owed--) {
      const back = 1 - this.front;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.heights[back].fbo);
      this.bind(p, 'uHeight', 0, this.heights[this.front].tex);
      gl.uniform1i(p.u.uDrops, this.drops);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.front = back;
      this.drops = 0;
    }
  }

  private sortByDepth(koi: Koi[]) {
    const o = this.order;
    o.length = koi.length;
    for (let i = 0; i < koi.length; i++) {
      let j = i;
      for (; j > 0 && o[j - 1].depth < koi[i].depth; j--) o[j] = o[j - 1];
      o[j] = koi[i];
    }
  }

  private drawKoi(p: Program, all: Koi[], shadow: number) {
    const gl = this.gl;
    gl.bindVertexArray(this.koiVao);
    for (const k of this.order) {
      const size = 1.05 - k.depth * 0.12;
      const steer = Math.min(1, Math.abs(k.turn) * 0.5);
      const spread = Math.min(1, 0.95 - k.drive * 0.75 + steer * 0.3 + 0.08 * Math.sin(k.phase * 0.5));
      gl.uniform2fv(p.u.uSpine, k.spine);
      gl.uniform4f(p.u.uFish, k.length * size, k.girth, k.depth, k.presence);
      gl.uniform4f(p.u.uMove, spread, Math.sin(k.phase - 3) * (0.4 + k.drive) + k.turn * 0.5, shadow, k.seed);
      if (!shadow) {
        gl.uniform1f(p.u.uRow, all.indexOf(k));
        gl.uniform3fv(p.u.uFin, FINS[VARIETIES[k.variety]]);
      }
      gl.drawElements(gl.TRIANGLES, this.koiIndexCount, gl.UNSIGNED_SHORT, 0);
    }
  }

  private writeFloaters(garden: Garden): number {
    let n = 0;
    n = this.writeList(garden.pads, 0, n);
    n = this.writeList(garden.petals, 6, n);
    n = this.writeList(garden.lotus, 4, n);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.plantBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.plantData);
    return n;
  }

  private writeList(list: Floater[], column: number, n: number): number {
    const d = this.plantData;
    for (const f of list) {
      if (f.presence < 0.01) continue;
      const o = n * 8;
      d[o] = f.x;
      d[o + 1] = f.y;
      d[o + 2] = f.radius;
      d[o + 3] = f.rot;
      d[o + 4] = column + f.variant;
      d[o + 5] = f.presence;
      d[o + 6] = f.seed;
      n++;
    }
    return n;
  }

  private drawFireflies(time: number, density: number, night: number) {
    const gl = this.gl;
    const count = Math.round(density * MAX_FIREFLIES);
    if (!count || night < 0.35) return;
    const d = this.flyData;
    const s = this.flySeeds;
    const scale = this.canvas.height / this.worldH;
    for (let i = 0; i < count; i++) {
      const a = s[i * 3];
      const b = s[i * 3 + 1];
      const c = s[i * 3 + 2];
      const t = time * (0.05 + c * 0.05);
      d[i * 4] = this.worldW * (0.5 + 0.48 * Math.sin(t * 1.7 + a * 40) * Math.cos(t * 0.6 + b * 30));
      d[i * 4 + 1] = this.worldH * (0.5 + 0.46 * Math.sin(t * 1.3 + c * 50 + Math.cos(t * 2.1 + a * 9)));
      const blink = Math.max(0, Math.sin(time * (0.7 + b * 0.6) + a * 60));
      d[i * 4 + 2] = Math.min(1, (night - 0.35) * 2.5) * blink * blink;
      d[i * 4 + 3] = Math.max(8, scale * (0.075 + 0.04 * c));
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flyBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
    gl.useProgram(this.firefly.id);
    gl.bindVertexArray(this.flyVao);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, count);
  }

  destroy() {
    const gl = this.gl;
    this.programs.forEach((p) => gl.deleteProgram(p.id));
    this.textures.forEach((t) => gl.deleteTexture(t));
    this.fbos.forEach((f) => gl.deleteFramebuffer(f));
    this.buffers.forEach((b) => gl.deleteBuffer(b));
    this.vaos.forEach((v) => gl.deleteVertexArray(v));
    // Hand the GPU memory back now instead of whenever the canvas is collected.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Half width of a koi from above, snout (0) to tail root (1), widest behind the gills. */
function bodyWidth(s: number): number {
  const table = [0.0, 0.5, 0.71, 0.84, 0.92, 0.97, 1, 1, 0.985, 0.955, 0.91, 0.855, 0.79, 0.715, 0.635, 0.555, 0.475, 0.4, 0.335, 0.28, 0.245];
  if (s < 0.05) return 0.5 * Math.sqrt(s / 0.05);
  const f = Math.min(s, 0.9999) * 20;
  const i = Math.floor(f);
  return table[i] + (table[i + 1] - table[i]) * (f - i);
}
