/** Colours are linear in the maths and stored as square roots in 8-bit targets to avoid banding. */
const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 71.7)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; }
  return s;
}
`;

/**
 * Seconds after which the time given to the shaders starts over; days of uptime would exceed float precision.
 * Seamless because time only scrolls tiling textures, and every scroll rate times this is a whole number.
 */
export const TIME_LOOP = 5000;

/** Light shared by every drawing pass. */
const LIGHT = `
layout(std140) uniform Light {
  vec4 uWorld;    // size of the visible pond, time, clarity
  vec4 uDir;      // light direction, night
  vec4 uKey;      // direct light, moon
  vec4 uAmbient;
  vec4 uSky;
  vec4 uGlow;
  vec4 uDisc;     // mirrored sun or moon (slope), mirrored lantern (slope)
};
const float CAM = 2.1;
vec3 lantern(vec2 p) {
  vec2 d = p - vec2(uWorld.x * .97, uWorld.y * 1.02);
  return uGlow.rgb * .34 / (.35 + dot(d, d) * 3.2);
}
vec3 absorbance() { return mix(vec3(1.7, .85, 1.75), vec3(.85, .30, .38), uWorld.w); }
vec3 scatter() {
  vec3 c = mix(vec3(.027, .038, .012), vec3(.004, .024, .022), uWorld.w);
  return c * (uAmbient.rgb * .9 + uKey.rgb * .42);
}
vec3 film(vec3 c) {
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}
`;

const WATER_LIGHT = `
uniform sampler2D uCaustics, uShadow;
float caustic(vec2 p, float blur) {
  float t = uWorld.z;
  float a = textureLod(uCaustics, p * .92 + vec2(t * .021, t * .013), blur).r;
  float b = textureLod(uCaustics, p.yx * vec2(1.09, -1.09) + vec2(-t * .017, t * .019), blur).r;
  float c = (a + b) * 3.1;
  return c * (.3 + c * .7);
}
// Light arriving at depth z. shade.r = lily shadow, shade.g = koi shadow.
vec3 underLight(vec2 p, float z, vec2 shade) {
  float c = caustic(p, .4 + z * .8 + (1. - uWorld.w) * 3.);
  float strength = mix(.25, 1., uWorld.w);
  float direct = mix(1., c, strength * .8);
  return uAmbient.rgb * (1. - .55 * shade.r) * (1. - .3 * shade.g)
    + uKey.rgb * uDir.z * direct * (1. - .92 * shade.r) * (1. - .7 * shade.g)
    + lantern(p);
}
vec2 shadeAt(vec2 p, float z) {
  return texture(uShadow, (p + uDir.xy / uDir.z * z * .24) / uWorld.xy).rg;
}
`;

export const FULLSCREEN_VS = `${HEAD}
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(vUv * 2. - 1., 0, 1);
}`;

// ---------------------------------------------------------------- baked once

/** Tileable wave field, shared by the wave normals and the caustics. */
const WAVES = `
float waveHash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
vec3 waves(vec2 p, float lo, float hi, float seed) {
  vec3 s = vec3(0);
  for (float i = 0.; i < 26.; i++) {
    float a = 6.2832 * waveHash(i + seed), m = mix(lo, hi, waveHash(i + seed + 40.));
    vec2 k = round(vec2(cos(a), sin(a)) * m);
    float amp = 1. / (1. + dot(k, k)), ph = 6.2832 * (dot(k, p) + waveHash(i + seed + 90.));
    s += amp * vec3(sin(ph), cos(ph) * k);
  }
  return s;
}
`;

/** RG wave slope, B soft noise, A fine noise. */
export const NOISE_TILE_FS = `${HEAD}${WAVES}${NOISE}
in vec2 vUv; out vec4 o;
float tiled(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p), a = mod(i, period), b = mod(i + 1., period);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(a + period), hash(vec2(b.x, a.y) + period), f.x), mix(hash(vec2(a.x, b.y) + period), hash(b + period), f.x), f.y);
}
float cloud(float period) {
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) { s += a * tiled(vUv * period, period); period *= 2.; a *= .5; }
  return s;
}
void main() {
  vec3 w = waves(vUv, 2., 9., 3.);
    o = vec4(w.yz * .21 + .5, cloud(4.), cloud(13.));
}`;

/** Real caustics: a grid of light is refracted by the waves and brightens where it folds together. */
export const CAUSTICS_VS = `${HEAD}${WAVES}
out vec2 vOld, vNew;
void main() {
  int cell = gl_VertexID / 6, c = gl_VertexID % 6;
  vec2 corner = vec2(c == 1 || c == 2 || c == 4, c == 2 || c == 4 || c == 5);
  vOld = (vec2(cell % 220, cell / 220) + corner) / 220. * 1.5 - .25;
  vNew = vOld + waves(vOld, 2., 7., 11.).yz * .034;
  gl_Position = vec4(vNew * 2. - 1., 0, 1);
}`;
export const CAUSTICS_FS = `${HEAD}
in vec2 vOld, vNew; out vec4 o;
float area(vec2 a, vec2 b) { return abs(a.x * b.y - a.y * b.x); }
void main() {
  float gain = area(dFdx(vOld), dFdy(vOld)) / max(area(dFdx(vNew), dFdy(vNew)), 1e-9);
  o = vec4(vec3(min(gain * .13, .8)), 1);
}`;

/** Pond bed: river stones settled into silt. RGB colour, A water depth. */
export const BED_FS = `${HEAD}${NOISE}
in vec2 vUv; out vec4 o;
uniform vec2 uSize;
struct Stones { float h; vec2 id; float edge; };
Stones stones(vec2 p, float scale, float fill) {
  p *= scale;
  vec2 g = floor(p);
  Stones s = Stones(0., vec2(0), 0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = g + vec2(x, y), r = hash2(c + scale);
    if (hash(c * 1.7 + scale) > fill) continue;
    vec2 d = p - c - .22 - r * .56;
    float a = r.x * 6.28;
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
    d.x *= 1.15 + r.y * .6;
    d += (noise(p * 2.3 + r * 9.) - .5) * .2;
    float q = dot(d, d) / pow(.36 + .24 * r.y, 2.);
    float h = sqrt(max(0., 1. - q * q));
    if (h > s.h) s = Stones(h, c, q);
  }
  return s;
}
vec4 layer(vec2 p) {
  // height in x, stone id in yz, size class in w
  vec4 best = vec4(fbm(p * 9.) * .18, 0, 0, 0);
  Stones a = stones(p + 3.1, 19., .95); if (a.h * .22 > best.x) best = vec4(a.h * .22 + .02, a.id, 1);
  Stones b = stones(p + 1.7, 10., .72); if (b.h * .42 > best.x) best = vec4(b.h * .42 + .03, b.id + 40., 2);
  Stones c = stones(p + 9.2, 5.8, .22);  if (c.h * .8 > best.x) best = vec4(c.h * .8 + .04, c.id + 90., 3);
  return best;
}
vec4 bed(vec2 p) {
  float e = .0035;
  vec4 s = layer(p);
  vec2 slope = vec2(layer(p + vec2(e, 0)).x, layer(p + vec2(0, e)).x) - s.x;
  vec3 n = normalize(vec3(-slope / e * .05, 1));
  // Fine grain is rotated so its lattice never lines up with the pixels.
  vec2 gp = mat2(.8, .6, -.6, .8) * p + 2.7;
  float r = hash(s.yz + 5.), r2 = hash(s.yz + 17.);
  vec3 warm = mix(vec3(.13, .098, .062), vec3(.21, .175, .125), r2), cool = mix(vec3(.045, .052, .048), vec3(.115, .12, .105), r2);
  vec3 stone = r > .55 ? warm : cool;
  if (r > .94) stone = vec3(.32, .30, .25);
  if (r2 < .1) stone = vec3(.15, .075, .045);
  stone *= .72 + .55 * fbm(gp * 46. + r * 30.);
  stone *= .9 + .2 * noise(gp * 230.);
  vec3 silt = mix(vec3(.042, .038, .022), vec3(.095, .08, .046), fbm(gp * 24.)) * (.8 + .4 * noise(gp * 190.));
  float size = s.w;
  vec3 col = size > .5 ? stone : silt;
  // Fine silt dusts the stones and pools between them.
  col = mix(col, silt, smoothstep(.36, .62, fbm(gp * 4. + 4.)) * .85);
  col *= .35 + .65 * smoothstep(0., .3, s.x);
  col *= .5 + .62 * max(0., dot(n, normalize(vec3(-.35, .55, .8))));
  vec2 q = p / uSize * 2. - 1.;
  q.x *= mix(1., uSize.x / uSize.y, .15);
  float bowl = 1. - smoothstep(.3, 1.35, length(q * vec2(.95, .92)) + (fbm(p * 2.) - .5) * .5);
  float depth = clamp(.34 + .72 * bowl - s.x * .1, 0., 1.);
  return vec4(col, depth);
}
void main() {
  vec2 p = vUv * uSize, px = fwidth(p) * .25;
  vec4 c = bed(p + px * vec2(-1.5, -.5)) + bed(p + px * vec2(.5, -1.5)) + bed(p + px * vec2(1.5, .5)) + bed(p + px * vec2(-.5, 1.5));
  c *= .25;
  o = vec4(sqrt(c.rgb), c.a);
}`;

/** One koi seen from above, snout at the left. */
export const SKIN_FS = `${HEAD}${NOISE}
in vec2 vUv; out vec4 o;
uniform int uKind; uniform float uSeed;
float blotch(vec2 q, float scale, float amount, float soft) {
  q += (vec2(noise(q * 9. + uSeed), noise(q * 9. + uSeed + 50.)) - .5) * .05;
  return smoothstep(-soft, soft, noise(q * scale + uSeed * 3.7) * .7 + noise(q * scale * 2.3 + uSeed) * .3 - 1. + amount);
}
void main() {
  float x = vUv.x, v = vUv.y * 2. - 1., av = abs(v);
  float wide = .1 * sqrt(clamp(x * 6., 0., 1.)) * mix(1., .3, smoothstep(.35, 1., x));
  vec2 q = vec2(x * .8, v * wide);          // physical position on the body
  float head = 1. - smoothstep(.185, .215, x + av * av * .03);
  vec3 white = vec3(.62, .59, .53), hi = mix(vec3(.56, .030, .004), vec3(.72, .080, .007), hash(vec2(uSeed, 2)));
  vec3 ink = vec3(.018, .02, .026);
  float back = 1. - smoothstep(.78, .97, av + (noise(q * 40.) - .5) * .2);
  float red = blotch(q, 7.5, .5, .012) * back * smoothstep(.035, .06, x + av * .02) * (1. - smoothstep(.9, .95, x));
  float sumi = blotch(q + 9., 17., .33, .012) * back;
  float net = 0.;
  vec3 col = white;
  float metal = 0.;
  if (uKind == 0) col = mix(white, hi, red);
  else if (uKind == 1) {
    float w = blotch(q + 3., 8., .5, .02), r = blotch(q + 21., 8., .5, .015);
    col = mix(ink, white, w); col = mix(col, hi * .9, r * smoothstep(.1, 1., w + .35));
    col = mix(col, ink, blotch(q + 5., 12., .4, .015));
  } else if (uKind == 2) { col = mix(vec3(.70, .36, .03), vec3(.82, .50, .085), fbm(q * 30.)); metal = 1.; net = .35; }
  else if (uKind == 3) { col = mix(white, hi, red); col = mix(col, ink, sumi * (1. - head)); }
  else if (uKind == 4) {
    col = mix(vec3(.05, .085, .125), vec3(.15, .21, .26), .35 + .4 * noise(q * 20.));
    col = mix(col, vec3(.44, .47, .46), head * .75);
    col = mix(col, hi * .92, smoothstep(.62, .8, av + (noise(q * 45.) - .5) * .25) * smoothstep(.1, .2, x)); net = 1.;
  } else if (uKind == 5) {
    vec2 d = vec2((x - .115) * .8, v * wide);
    col = mix(white, hi, 1. - smoothstep(.026, .03, length(d) + (noise(q * 60.) - .5) * .008));
  } else if (uKind == 6) { col = mix(vec3(.84, .84, .8), vec3(.92, .52, .06), red); metal = .8; }
  else if (uKind == 7) { col = mix(vec3(.28, .19, .085), vec3(.42, .30, .14), fbm(q * 14.)); net = .8; }
  else if (uKind == 8) { col = vec3(.80, .81, .80); metal = 1.; net = .3; }
  else { col = mix(vec3(.80, .78, .7), vec3(.86, .26, .035), blotch(q, 6., .66, .03) * back); metal = .8; net = .8; }

  // Scales: staggered rows that wrap around the body.
  vec2 g = vec2(x * 44., asin(clamp(v, -1., 1.)) * 7.);
  float row = floor(g.y);
  g.x += .5 * mod(row, 2.);
  vec2 f = fract(g) - .5;
  float arc = length(vec2(f.x * .8 - .28, f.y * .95));
  float rim = smoothstep(.42, .66, arc);
  float body = (1. - head) * (1. - smoothstep(.93, 1., x));
  float glint = (1. - smoothstep(.1, .5, arc)) * hash(vec2(row, floor(g.x)) + uSeed);
  col *= 1. - body * rim * mix(.24, .55, net);
  col = mix(col, vec3(.40, .46, .50), body * rim * net * .2);
  col *= 1. + body * glint * (.1 + .32 * metal);
  // Spine ridge and the shadow line beside it.
  col *= 1. - .16 * (1. - smoothstep(.0, .07, av)) * smoothstep(.24, .3, x);

  // Head: gill plates, nostrils, cheek shading, eyes.
  float gill = abs(x + av * av * .035 - .205);
  col *= 1. - .4 * (1. - smoothstep(0., .009, gill)) * smoothstep(.2, .5, av);
  float side = av * wide / .8;
  col *= 1. - .6 * (1. - smoothstep(.0018, .0036, length(vec2(x - .036, side - .021))));
  col *= 1. - .09 * head * (1. - smoothstep(.0, .012, abs(side - .034 - x * .08)));
  col = mix(col, col * vec3(1.06, .9, .84), head * (1. - smoothstep(.0, .05, x)));
  float eye = length(vec2(x - .092, (av - .87) * wide * 1.05));
  col = mix(col, vec3(.3, .24, .12), 1. - smoothstep(.0092, .0112, eye));
  col = mix(col, vec3(.006), 1. - smoothstep(.0066, .0084, eye));
  o = vec4(sqrt(clamp(col, 0., 1.)), metal);
}`;

/**
 * Lily pads (columns 0-3) and lotus blossoms (4-5).
 * Top row: colour + coverage. Bottom row: surface slope for lighting.
 */
export const PLANTS_FS = `${HEAD}${NOISE}
in vec2 vUv; out vec4 o;
float H = 0.;   // surface height, filled in by the drawings
float ANG(float a) { return atan(sin(a), cos(a)); }

vec4 pad(vec2 p, float id) {
  float r = length(p), a = atan(p.y, p.x), k = id * 31.7;
  float edge = .93 + .016 * sin(a * 5. + k) + .012 * sin(a * 11. + k * 2.) + .006 * noise(vec2(a * 14., k));
  // The notch: two rounded lobes parting towards the stem.
  float cut = abs(ANG(a)) - mix(.10, .25, hash(vec2(id, 4))) * smoothstep(-.1, .9, r) - .02;
  float lobe = smoothstep(.72, 1., r) * .16 * exp(-abs(cut) * 9.);
  float cover = smoothstep(.006, -.006, r - edge + lobe) * smoothstep(-.004, .012, cut * r);
  // Veins fork on their way out.
  float n = 17., bend = (noise(vec2(r * 4., k)) - .5) * .06;
  float fa = (a + bend) / 6.2832 * n, cell = abs(fract(fa) - .5);
  float vein = 1. - smoothstep(.0, .02 + .012 / max(r, .1), cell / max(r, .1) * r * .9);
  float split = smoothstep(.34, .95, r) * .3;
  float fork = 1. - smoothstep(.0, .035, abs(cell - split));
  fork *= smoothstep(.36, .45, r) * .75;
  float veins = max(vein * (1. - smoothstep(.55, .9, r) * .6), fork) * (1. - smoothstep(.86, .93, r));
  float web = noise(p * 26. + k) * .6 + noise(p * 60.) * .4;
  float m = fbm(p * 2.4 + k);
  vec3 deep = mix(vec3(.014, .062, .018), vec3(.028, .092, .02), hash(vec2(id, 8)));
  vec3 fresh = mix(vec3(.05, .145, .03), vec3(.085, .18, .034), hash(vec2(id, 9)));
  vec3 col = mix(deep, fresh, smoothstep(.25, .75, m) * .75 + .12 * web);
  col = mix(col, vec3(.15, .26, .075), veins * .4);
  col = mix(col, vec3(.17, .25, .08), (1. - smoothstep(.0, .1, r)) * .8);
  float age = smoothstep(.52, .72, fbm(p * 3.1 + k + 20.) * .75 + r * .3);
  col = mix(col, vec3(.17, .125, .025), age * .5 * smoothstep(.4, .9, r));
  col = mix(col, vec3(.11, .04, .018), smoothstep(.86, .93, r + .03 * noise(vec2(a * 9., k))) * .6);
  col *= 1. - .35 * smoothstep(.72, .9, noise(p * 9. + k * 3.)) * smoothstep(.3, .6, r);
  H = -veins * .02 + m * .1 + .05 * smoothstep(.8, .93, r) + web * .008;
  // Dew
  for (int i = 0; i < 9; i++) {
    vec2 h = hash2(vec2(i, id + 60.)), d = p - vec2(cos(h.x * 6.28), sin(h.x * 6.28)) * (.2 + .6 * h.y);
    float s = .014 + .03 * hash(vec2(i, id + 80.)) * h.y, q = length(d) / s;
    if (q < 1.) { H += sqrt(1. - q * q) * s * 1.3; col = mix(col * 1.35, col * .62, smoothstep(-.8, .8, dot(d, vec2(-.5, .8)) / s)); }
  }
  return vec4(col, cover);
}

vec4 lotus(vec2 p, float id) {
  vec4 c = vec4(0);
  float shade = 0.;
  vec3 tip = id < .5 ? vec3(.60, .085, .20) : vec3(.80, .42, .48), base = id < .5 ? vec3(.93, .62, .68) : vec3(.95, .9, .86);
  for (int ring = 0; ring < 4; ring++) {
    float R = float(ring), n = ring == 3 ? 6. : 8., len = mix(.95, .42, R / 3.), w = mix(.25, .15, R / 3.);
    for (float i = 0.; i < n; i++) {
      float j = hash(vec2(i + R * 13., id)), a = (i + R * .5 + (j - .5) * .28) / n * 6.2832;
      vec2 d = vec2(dot(p, vec2(cos(a), sin(a))), dot(p, vec2(-sin(a), cos(a))));
      float L = len * (.9 + .16 * j), x = d.x / L;
      if (x < 0. || x > 1.05) continue;
      float hw = w * pow(max(sin(3.1416 * pow(x, .82) * .98), 0.), .72) * mix(1., .86, x);
      float e = hw - abs(d.y), v = d.y / max(hw, .001);
      float cover = smoothstep(0., .012, e);
      // Each petal darkens what lies under its edge.
      c.rgb *= 1. - .36 * smoothstep(-.08, .0, e) * (1. - cover) * smoothstep(1.05, .8, x);
      vec3 col = mix(base, tip, smoothstep(.25, 1., x + v * v * .22));
      col *= .74 + .3 * x + .1 * (1. - v * v);
      col *= 1. - .1 * smoothstep(.6, 1., abs(sin(v * 9.))) * (1. - x * .5);
      col = mix(col, vec3(.8, .75, .35), (1. - smoothstep(.0, .4, x)) * .35);
      c.rgb = mix(c.rgb, col, cover); c.a = max(c.a, cover);
      H = mix(H, .1 * R + .24 * x * x + .12 * v * v, cover);
    }
  }
  float r = length(p), a = atan(p.y, p.x);
  float st = smoothstep(.2, .19, r + .02 * sin(a * 34.));
  c.rgb = mix(c.rgb, vec3(.90, .55, .07) * (.55 + .5 * abs(sin(a * 17.))), st);
  c.rgb = mix(c.rgb, vec3(.55, .56, .12) * (1. - .35 * smoothstep(.02, .012, abs(fract(r * 16.) - .5) * .1)), smoothstep(.105, .09, r));
  return c;
}

void main() {
  vec2 g = vUv * vec2(6, 2);
  vec2 p = (fract(g) * 2. - 1.) * 1.04;
  float id = floor(g.x);
  vec4 c = id < 3.5 ? pad(p, id) : lotus(p, id - 4.);
  if (g.y > 1.) { o = vec4(sqrt(c.rgb), c.a); return; }
  vec2 s = clamp(vec2(dFdx(H) / dFdx(p.x), dFdy(H) / dFdy(p.y)), -1.5, 1.5);
  o = vec4(s / 3. + .5, 0, 1);
}`;

// ---------------------------------------------------------------- every frame

/** Water surface as a height field. R height, G previous height, in world units. */
export const RIPPLE_FS = `${HEAD}
in vec2 vUv; out vec4 o;
uniform sampler2D uHeight;
uniform vec2 uWorldSize; uniform float uSpeed; uniform int uDrops;
uniform vec4 uSegment[10]; uniform vec2 uPush[10];
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), m = textureSize(uHeight, 0) - 1;
  vec2 h = texelFetch(uHeight, c, 0).rg;
  float around = texelFetch(uHeight, ivec2(max(c.x - 1, 0), c.y), 0).r + texelFetch(uHeight, ivec2(min(c.x + 1, m.x), c.y), 0).r
    + texelFetch(uHeight, ivec2(c.x, max(c.y - 1, 0)), 0).r + texelFetch(uHeight, ivec2(c.x, min(c.y + 1, m.y)), 0).r;
  float next = h.r + (h.r - h.g) * .986 + uSpeed * (around - 4. * h.r);
  next *= .9975;
  vec2 p = vUv * uWorldSize;
  for (int i = 0; i < uDrops; i++) {
    vec2 a = uSegment[i].xy, ab = uSegment[i].zw - a, pa = p - a;
    float d = length(pa - ab * clamp(dot(pa, ab) / max(dot(ab, ab), 1e-8), 0., 1.)) / uPush[i].x;
    // A dent with a raised rim, so no water is created.
    next -= uPush[i].y * (1. - d * d) * exp(-d * d);
  }
  o = vec4(clamp(next, -.05, .05), h.r, 0, 1);
}`;

export const BED_DRAW_FS = `${HEAD}${LIGHT}${WATER_LIGHT}
in vec2 vUv; out vec4 o;
uniform sampler2D uBed, uNoise; uniform vec2 uBedSize;
void main() {
  vec2 p = vUv * uWorld.xy;
  vec4 bed = texture(uBed, p / uBedSize);
  vec3 col = bed.rgb * bed.rgb;
  float murk = 1. - uWorld.w;
  float algae = texture(uNoise, p * .7).b * .6 + texture(uNoise, p * 2.6).a * .4;
  col = mix(col, vec3(.05, .085, .02) * (.6 + algae), smoothstep(.75 - murk * .5, 1.05 - murk * .45, algae) * murk * .95);
  float d = bed.a;
  vec3 T = exp(-absorbance() * d * 1.9);
  o = vec4(sqrt(col * underLight(p, d, shadeAt(p, d)) * T + scatter() * (1. - T)), 1);
}`;

/** Bends a flat koi along its spine. Parts: 0 body, 1 tail, 2 dorsal, 3 pectoral, 4 pelvic fins. */
const KOI_BODY = `
layout(location = 0) in vec4 aShape;   // part, along, across, half width or side
uniform vec2 uSpine[14];
uniform vec4 uFish;   // length, girth, depth, presence
uniform vec4 uMove;   // fin spread, sway, shadow flag, seed
flat out int vPart; out vec4 vShape; out vec2 vPos, vAcross;
vec2 spineAt(float t, out vec2 tangent) {
  float f = clamp(t, 0., 1.) * 13.;
  int i = int(min(floor(f), 12.));
  float u = f - float(i);
  vec2 a = uSpine[max(i - 1, 0)], b = uSpine[i], c = uSpine[i + 1], d = uSpine[min(i + 2, 13)];
  vec2 k1 = (c - a) * .5, k2 = (d - b) * .5;
  float u2 = u * u, u3 = u2 * u;
  tangent = -normalize((6. * u2 - 6. * u) * b + (3. * u2 - 4. * u + 1.) * k1 + (6. * u - 6. * u2) * c + (3. * u2 - 2. * u) * k2 + 1e-6);
  return (2. * u3 - 3. * u2 + 1.) * b + (u3 - 2. * u2 + u) * k1 + (3. * u2 - 2. * u3) * c + (u3 - u2) * k2;
}
void koiVertex() {
  int part = int(aShape.x);
  float s = aShape.y, v = aShape.z, len = uFish.x, fat = uMove.z > .5 ? 1.18 : 1.;
  vec2 fwd, pos;
  vShape = aShape; vPart = part;
  if (part == 0) {
    pos = spineAt(s * .8, fwd);
    vAcross = vec2(-fwd.y, fwd.x);
    pos += vAcross * v * aShape.w * .098 * len * uFish.y * fat;
  } else if (part == 1) {
    pos = spineAt(.76 + s * .24, fwd);
    vAcross = vec2(-fwd.y, fwd.x);
    float flare = .021 + (.05 + .022 * uMove.x) * pow(s, .8);
    pos += vAcross * (v * flare + uMove.y * s * s * .02) * len * fat;
  } else if (part == 2) {
    pos = spineAt(.29 + s * .3, fwd);
    vAcross = vec2(-fwd.y, fwd.x);
    pos += vAcross * ((v * .5 + .5) * uMove.y * .034 * sin(s * 2.6) + v * .010) * len;
  } else {
    bool pect = part == 3;
    float side = aShape.w, b = v * .5 + .5;
    pos = spineAt(pect ? .225 : .47, fwd);
    vec2 back = -fwd, outw = vec2(-fwd.y, fwd.x) * side;
    float open = pect ? uMove.x : .35 + uMove.x * .3;
    float a = mix(.22, .62 + open * .85, b) ;
    float ray = (pect ? .165 : .085) * (.62 + .38 * sin(3.1416 * (b * .72 + .28)));
    pos += outw * len * uFish.y * (pect ? .07 : .062);
    // Rays curl back towards their tips.
    pos += (back * cos(a) + outw * sin(a)) * s * ray * len + back * s * s * .03 * len;
    vAcross = outw;
  }
  vPos = pos;
}
`;

export const KOI_VS = `${HEAD}${LIGHT}${KOI_BODY}
void main() {
  koiVertex();
  gl_Position = vec4(vPos / uWorld.xy * 2. - 1., 0, 1);
}`;

export const KOI_FS = `${HEAD}${LIGHT}${WATER_LIGHT}
flat in int vPart; in vec4 vShape; in vec2 vPos, vAcross; out vec4 o;
uniform sampler2D uSkins; uniform float uRow; uniform vec4 uFish, uMove; uniform vec3 uFin;
void main() {
  float s = vShape.y, v = vShape.z, av = abs(v), alpha;
  vec3 col, n = vec3(0, 0, 1);
  float metal = 0.;
  if (vPart == 0) {
    float vv = clamp(v, -1., 1.);
    vec4 t = texture(uSkins, vec2(s, (uRow + clamp(vv * .5 + .5, .01, .99)) / 12.));
    col = t.rgb * t.rgb; metal = t.a;
    n = normalize(vec3(normalize(vAcross) * vv * 1.05, sqrt(1.02 - vv * vv)));
    alpha = 1. - smoothstep(1. - fwidth(v) * 1.5, 1., av);
    alpha *= 1. - smoothstep(.95, 1., s) * .6;
  } else {
    // Translucent fins with fine rays.
    float rays = vPart == 1 ? v * mix(5., 9., s) : v * 6.5;
    float ray = .5 + .5 * cos(rays * 6.2832);
    col = uFin * (.72 + .3 * ray);
    if (vPart == 1) {
      float tip = .66 + .34 * pow(av, 1.3);
      alpha = smoothstep(tip, tip - .1, s) * (1. - smoothstep(.86, 1., av));
      vec3 root = texture(uSkins, vec2(.97, (uRow + .5) / 12.)).rgb;
      col = mix(root * root, col, smoothstep(.0, .3, s));
      alpha *= mix(.95, .42 + .22 * ray, smoothstep(.0, .55, s));
    } else if (vPart == 2) {
      alpha = .62 * (1. - av * av) * smoothstep(0., .1, s) * (1. - smoothstep(.85, 1., s));
    } else {
      alpha = (1. - smoothstep(.82, 1., s)) * (1. - smoothstep(.86, 1., av)) * mix(.8, .36 + .2 * ray, s);
    }
  }
  float z = uFish.z * .72;
  vec3 light = underLight(vPos, z * .6, shadeAt(vPos, z * .7) * vec2(1, 0));
  float lit = max(0., dot(n, uDir.xyz)) / uDir.z;
  light *= .3 + .7 * mix(n.z, lit, .5);
  col *= light;
  vec3 h = normalize(uDir.xyz + vec3(0, 0, 1));
  col += (uKey.rgb * .16 + uAmbient.rgb * .05) * pow(max(0., dot(n, h)), 26.) * (.35 + metal) * (vPart == 0 ? 1. : 0.) * (1. - uFish.z * .6);
  vec3 T = exp(-absorbance() * z * 1.45);
  col = col * T + scatter() * (1. - T);
  o = vec4(sqrt(col), alpha * uFish.w);
}`;

/** Soft shadows on the bed, drawn small. R lily pads, G koi. */
export const KOI_SHADOW_VS = `${HEAD}${LIGHT}${KOI_BODY}
void main() {
  koiVertex();
  vec2 p = vPos - uDir.xy / uDir.z * (.75 - uFish.z * .6) * .13;
  gl_Position = vec4(p / uWorld.xy * 2. - 1., 0, 1);
}`;
export const KOI_SHADOW_FS = `${HEAD}
flat in int vPart; in vec4 vShape; in vec2 vPos, vAcross; out vec4 o;
uniform vec4 uFish;
void main() {
  float v = abs(vShape.z), a = vPart == 0 ? 1. - smoothstep(.35, 1., v) : .4 * (1. - smoothstep(.3, 1., v)) * (1. - vShape.y * .7);
  o = vec4(0, a * uFish.w, 0, 1);
}`;

/** Everything that floats, as instanced squares. */
const PLANT_INSTANCE = `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPlace;   // x, y, radius, rotation
layout(location = 2) in vec4 aLook;    // atlas column (6+ = loose petal), presence, seed, lift
`;
export const PLANT_SHADOW_VS = `${HEAD}${LIGHT}${PLANT_INSTANCE}
out vec2 vP;
void main() {
  vP = aCorner * 1.25;
  gl_Position = vec4((aPlace.xy + vP * aPlace.z) / uWorld.xy * 2. - 1., 0, 1);
  if (aLook.x > 3.5) gl_Position = vec4(2);
  vP /= max(aLook.y, .01);
}`;
export const PLANT_SHADOW_FS = `${HEAD}
in vec2 vP; out vec4 o;
void main() { o = vec4(1. - smoothstep(.72, 1.08, length(vP)), 0, 0, 1); }`;

export const PLANT_VS = `${HEAD}${LIGHT}${PLANT_INSTANCE}
uniform sampler2D uHeight;
out vec2 vP, vPos, vTilt; out vec4 vLook; flat out vec2 vRot;
void main() {
  vec2 e = vec2(aPlace.z * .5, 0), at = aPlace.xy;
  // Pads ride the ripples: tilt from the slope across them, and a nudge along it.
  vec2 slope = vec2(
    texture(uHeight, (at + e.xy) / uWorld.xy).r - texture(uHeight, (at - e.xy) / uWorld.xy).r,
    texture(uHeight, (at + e.yx) / uWorld.xy).r - texture(uHeight, (at - e.yx) / uWorld.xy).r) / aPlace.z;
  float bob = texture(uHeight, at / uWorld.xy).r;
  vRot = vec2(cos(aPlace.w), sin(aPlace.w));
  vP = aCorner * 1.04;
  vec2 r = mat2(vRot.x, vRot.y, -vRot.y, vRot.x) * vP;
  float grow = aLook.y * (2. - aLook.y);
  vPos = at + r * aPlace.z * grow * (1. + bob * 2.5) - slope * .035;
  vTilt = slope; vLook = aLook;
  gl_Position = vec4(vPos / uWorld.xy * 2. - 1., 0, 1);
}`;
export const PLANT_FS = `${HEAD}${LIGHT}
in vec2 vP, vPos, vTilt; in vec4 vLook; flat in vec2 vRot; out vec4 o;
uniform sampler2D uPlants;
void main() {
  vec3 col; float alpha; vec2 slope;
  if (vLook.x < 5.5) {
    vec2 c = (vP / 1.04 * .5 + .5) * vec2(1. / 6., .5) + vec2(floor(vLook.x + .5) / 6., 0);
    vec4 t = texture(uPlants, c + vec2(0, .5));
    col = t.rgb * t.rgb; alpha = t.a * step(max(abs(vP.x), abs(vP.y)), 1.01);
    slope = (texture(uPlants, c, .8).rg - .5) * 2.4;
  } else {
    // Loose cherry petal: a cupped oval with a nick at the tip.
    vec2 q = vP * vec2(1., 1.25);
    float w = .74 * sqrt(max(0., 1. - q.x * q.x)) * (1. - .28 * q.x) - .22 * smoothstep(.6, 1., q.x) * (1. - smoothstep(0., .3, abs(q.y)));
    float e = w - abs(q.y);
    alpha = smoothstep(0., max(fwidth(q.y) * 1.6, .001), e);
    col = mix(vec3(.93, .66, .70), vec3(.88, .40, .50), smoothstep(.2, -1., q.x)) * (vLook.x > 7.5 ? vec3(1.05, 1.15, 1.1) : vec3(1));
    slope = q * .45;
  }
  slope = mat2(vRot.x, vRot.y, -vRot.y, vRot.x) * slope + vTilt * 1.4;
  vec3 n = normalize(vec3(-slope, 1));
  float lit = max(0., dot(n, uDir.xyz));
  vec3 light = uAmbient.rgb * (.75 + .25 * n.y) + uKey.rgb * lit * .92 + lantern(vPos) * 1.1;
  col *= light;
  // Waxy leaves pick up a broad sheen of sky.
  vec3 h = normalize(uDir.xyz + vec3(0, 0, 1));
  bool leaf = vLook.x < 3.5;
  if (leaf) {
    // Each leaf leans its own way, so some mirror the sky and some stay deep green.
    vec2 lean = vec2(cos(vLook.z * 40.), sin(vLook.z * 40.));
    float side = dot(mat2(vRot.x, vRot.y, -vRot.y, vRot.x) * vP, normalize(lean + normalize(uDir.xy)));
    col *= .82 + .3 * side;
    col += (uSky.rgb * .05 + uKey.rgb * .022) * smoothstep(-.1, 1., side - slope.x * .4 - slope.y * .4);
  }
  col += (uKey.rgb * .10 * pow(max(0., dot(n, h)), 40.) + uSky.rgb * .022) * (leaf ? 1. : .3);
  if (leaf) col *= mix(1., .9, smoothstep(.7, 1., length(vP)));
  alpha *= smoothstep(0., .15, vLook.y);
  o = vec4(film(col), alpha);
}`;

/** The surface itself: refraction, reflection, sparkle. */
export const SURFACE_FS = `${HEAD}${LIGHT}
in vec2 vUv; out vec4 o;
uniform sampler2D uUnder, uHeight, uNoise, uShadow;
uniform float uCalm;
void main() {
  vec2 p = vUv * uWorld.xy, px = 1. / vec2(textureSize(uHeight, 0)), cell = uWorld.xy * px;
  float t = uWorld.z;
  float h0 = texture(uHeight, vUv).r;
  float l = texture(uHeight, vUv - vec2(px.x, 0)).r, r = texture(uHeight, vUv + vec2(px.x, 0)).r;
  float b = texture(uHeight, vUv - vec2(0, px.y)).r, a = texture(uHeight, vUv + vec2(0, px.y)).r;
  vec2 ripple = vec2(r - l, a - b) / (2. * cell);
  float curve = (l + r + a + b - 4. * h0) / (cell.x * cell.x);

  vec4 w1 = texture(uNoise, p * .55 + vec2(t * .012, t * .008));
  vec4 w2 = texture(uNoise, p.yx * 1.35 + vec2(-t * .021, t * .016));
  vec2 breeze = ((w1.rg - .5) * .11 + (w2.gr - .5) * .06) * uCalm;
  vec2 slope = ripple + breeze;

  vec2 uv = clamp(vUv - slope * vec2(uWorld.y / uWorld.x, 1.) * .07, .001, .999);
  vec3 col = texture(uUnder, uv).rgb;
  col *= col;
  // Crests focus light on the bed, troughs spread it.
  col *= clamp(1. - curve * .035 * (.35 + .65 * uWorld.w), .55, 1.9);

  // Where a mirrored ray leaves the surface, as a slope across the sky.
  vec2 s = (p - uWorld.xy * .5) / CAM + 2. * slope;
  float foliage = texture(uNoise, s * .55 + vec2(.13, t * .0012)).b * .65 + texture(uNoise, s * 1.9 + vec2(t * .004, .4)).a * .35;
  vec3 mirror = uSky.rgb * mix(.28, 1.15, smoothstep(.36, .66, foliage));
  float grazing = length(s - vec2(0, -.35));
  float fresnel = .02 + .075 * pow(clamp(grazing, 0., 1.4), 1.6);
  float lily = texture(uShadow, vUv).r;
  col = mix(col, mirror, fresnel * (1. - lily * .5));

  vec2 toDisc = s - uDisc.xy - (breeze * 1.4 + ripple * 1.2) * uKey.w;
  float moon = uKey.w;
  float d = length(toDisc);
  float sun = exp(-d * d * 260.) * 1.1 + exp(-d * d * 30.) * .06;
  // Thin, wide patches of facing water break the mirrored lights into glints.
  float glints = smoothstep(.36, .62, texture(uNoise, p * vec2(1.8, 5.) + vec2(t * .006, t * .014)).a);
  float disc = smoothstep(.024, .010, d) * mix(.08, .22, glints) + exp(-d * d * 500.) * .03 * glints + exp(-d * 16.) * .022;
  // Never blended: both are zero at the handover, and sun glare must not show around a rising moon.
  col += (moon > 0. ? vec3(.78, .86, 1.) * disc * moon : uKey.rgb * sun) * (1. - lily * .7);
  // The lantern is only a faint warm shimmer.
  vec2 lamp = s - uDisc.zw;
  col += uGlow.rgb * (exp(-dot(lamp * vec2(58, 32), lamp * vec2(58, 32))) * .07 * glints + exp(-dot(lamp * vec2(17, 13), lamp * vec2(17, 13))) * .012);
  // Slopes facing the light catch a thin highlight, which is what makes ripples read as wet.
  float facing = dot(ripple, normalize(uDir.xy + 1e-4));
  col += (uSky.rgb * .14 + uKey.rgb * .05) * smoothstep(.05, .5, facing);
  col *= 1. - .15 * smoothstep(.05, .5, -facing);

  vec2 q = vUv - .5;
  col *= 1. - dot(q, q) * .42;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  o = vec4(film(col) + (grain - .5) / 255., 1);
}`;

export const FIREFLY_VS = `${HEAD}${LIGHT}
layout(location = 0) in vec4 aFly;   // x, y, brightness, size in pixels
out float vGlow;
void main() {
  vGlow = aFly.z;
  gl_PointSize = aFly.w;
  gl_Position = vec4(aFly.xy / uWorld.xy * 2. - 1., 0, 1);
}`;
export const FIREFLY_FS = `${HEAD}
in float vGlow; out vec4 o;
void main() {
  float d = length(gl_PointCoord * 2. - 1.);
  float halo = pow(max(0., 1. - d), 2.) * .62, core = smoothstep(.17, .06, d);
  o = vec4((vec3(.78, .95, .25) * halo + vec3(1., 1., .72) * core) * vGlow, 1);
}`;
