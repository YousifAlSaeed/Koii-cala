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
vec2 lampAt(float i) {
  float w = 6.28318 * uWorld.z / 5000.;   // whole turns per time loop
  vec2 home = i < .5 ? vec2(.43, .16) : vec2(.66, .17);   // low, so the moon has the top to itself
  return home * uWorld.xy + vec2(sin(w * 190. + i * 2.) * .035, cos(w * 145. + i * 4.) * .022);
}
vec3 lantern(vec2 p) {
  vec2 a = p - lampAt(0.), b = p - lampAt(1.);
  float da = dot(a, a), db = dot(b, b);
  return uGlow.r * (vec3(3.6, 1.30, .42) * (exp(-da * 9.) + exp(-db * 9.)) + vec3(.75, .24, .06) * (exp(-da * 2.2) + exp(-db * 2.2)));
}
vec3 absorbance() { return mix(vec3(1.1, .45, 1.2), vec3(0.2000, 0.0500, 0.0600), uWorld.w); }
vec3 scatter() {
  vec3 c = mix(vec3(.10, .15, .05), vec3(0.1100, 0.1900, 0.1800), uWorld.w);
  return c * (uAmbient.rgb * .9 + uKey.rgb * .42);
}
vec3 film(vec3 c) {
  c *= .43; c = mix(c, 1. - .35 * exp(-(c - .65) / .35), step(.65, c));
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}
`;

const WATER_LIGHT = `
uniform sampler2D uCaustics, uShadow;
float caustic(vec2 p, float blur) {
  float t = uWorld.z;
  float a = textureLod(uCaustics, p * .42 + vec2(t * .008, t * .005), blur + 1.6).r;
  float b = textureLod(uCaustics, p.yx * vec2(.55, -.55) + vec2(-t * .006, t * .007), blur + 1.8).r;
  float c = (a + b) * 3.1;
  return .86 + .42 * smoothstep(.55, 1.9, c) + .06 * c;
}
// Light arriving at depth z. shade.r = lily shadow, shade.g = koi shadow.
vec3 underLight(vec2 p, float z, vec2 shade) {
  float c = caustic(p, .4 + z * .8 + (1. - uWorld.w) * 3.);
  float strength = mix(.25, 1., uWorld.w);
  float direct = mix(1., c, strength * .8);
  vec3 cool = mix(vec3(1), vec3(.50, .78, 1.18), uDir.w);
  vec3 sunlit = mix(uKey.rgb, vec3(dot(uKey.rgb, vec3(.3333))) * vec3(.93, 1.03, 1.05), .55 * (1. - uDir.w) * smoothstep(.35, .75, uKey.b / max(uKey.r, .001)));
  // Low sun turns the pale water peach and rose instead of olive.
  float dusk = (1. - smoothstep(.2, .7, uKey.b / max(uKey.r, .001)));
  sunlit *= mix(vec3(1), vec3(1.42, 1.0, 1.45), dusk); cool *= mix(vec3(1), vec3(1.3, 1.08, 1.12), dusk);
  sunlit = mix(sunlit, vec3(dot(sunlit, vec3(.36, .44, .20))) * vec3(1.26, 1.0, .80), dusk * 0.70);
  return cool * uAmbient.rgb * (1. - .30 * shade.r) * (1. - .16 * shade.g)
    + cool * sunlit * uDir.z * direct * (1. - .52 * shade.r) * (1. - .42 * shade.g)
    + lantern(p) * (.55 * c * c * c) * (1. - .4 * shade.r);
}
vec2 shadeAt(vec2 p, float z) {
  return texture(uShadow, (p + uDir.xy / uDir.z * (z * .12 + .05)) / uWorld.xy).rg;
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

/** Pond bed: pale jade shallows, deeper pools with ragged edges, and mossy boulders. RGB colour, A water depth. */
export const BED_FS = `${HEAD}${NOISE}
in vec2 vUv; out vec4 o;
uniform vec2 uSize;

float pools(vec2 p) {
  vec2 w = p + (vec2(fbm(p * 2.1 + 4.), fbm(p * 2.1 + 19.)) - .5) * .85;
  float f = noise(w * vec2(1.15, 1.7) + vec2(11.7000, 2.6000)) * .72 + fbm(w * 3.4) * .34;
  vec2 q = p / uSize;
  // More depth along the far and near banks, open shallows in the middle.
  f += .17 * smoothstep(.70, 1., q.y) + .13 * smoothstep(.22, .0, q.y) - .16 * smoothstep(.5, .1, abs(q.y - .47)) ;
  return f + 0.000 + (noise(p * 30.) - .5) * .018;
}
vec4 bed(vec2 p) {
  float f = pools(p), deep = smoothstep(.575, .600, f), heart = smoothstep(.60, .86, f);
  float soft = fbm(p * 2.6 + 11.);
  vec3 shallow = mix(vec3(0.4200, 0.6600, 0.5800), vec3(0.7200, 0.8400, 0.7200), smoothstep(.32, .66, soft));
  shallow = mix(shallow, vec3(0.2800, 0.5600, 0.5400), smoothstep(.47, .58, f) * .6);
  vec3 blue = mix(vec3(0.0950, 0.3700, 0.4200), vec3(0.0350, 0.2150, 0.3000), heart);
  blue = mix(blue, vec3(0.1600, 0.4400, 0.4600), smoothstep(.5, .7, fbm(p * 4. + 31.)) * .4);
  vec3 col = mix(shallow, blue, deep);
  float d = mix(.10, .75, deep);
  // Stepping spots scattered around the pools.
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 9. : 17.;
    vec2 g = floor(p * sc);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = g + vec2(x, y), r = hash2(c + sc), at = (c + .2 + .6 * r) / sc;
      float near = smoothstep(.38, .57, noise(at * vec2(1.6, 2.2) + 3.) * .5 + noise(at * 3.7) * .3 + .1);
      if (hash(c * 1.3 + sc) > near * .20) continue;
      vec2 e = (p - at) * sc; float a = r.x * 6.28;
      e = mat2(cos(a), -sin(a), sin(a), cos(a)) * e; e.x *= 1.5;
      float m = smoothstep(.30 + .12 * r.y, .22 + .12 * r.y, length(e) + (noise(p * 40.) - .5) * .06);
      col = mix(col, mix(vec3(0.3600, 0.5600, 0.5200), vec3(0.1000, 0.3200, 0.3700), deep), m * .5);
    }
  }
  // Boulders: x, y (0-1), size, turn.
  vec4 B[7] = vec4[7](vec4(0.1300, 0.3000, 0.1000, 0.3000), vec4(0.3800, 0.7400, 0.1300, -0.2000), vec4(0.6000, 0.2400, 0.1550, 0.2000), vec4(0.8000, 0.6600, 0.1200, -0.3000), vec4(0.7000, 0.8200, 0.0600, 0.5000), vec4(0.2700, 0.1300, 0.0750, 0.1000), vec4(0.4600, 0.4200, 0.0600, 0.4000));
  float lumps = fbm(p * 14.), face = fbm(p * 9. + 5.), mossy = fbm(p * 7. + 3.), tuftN = fbm(p * 30.);
  for (int i = 0; i < 7; i++) {
    vec2 e = p - B[i].xy * uSize; float a = B[i].w;
    e = mat2(cos(a), -sin(a), sin(a), cos(a)) * e / B[i].z;
    e += (vec2(noise(e * 1.4 + float(i) * 7.), noise(e * 1.4 + float(i) * 7. + 40.)) - .5) * .5;
    e.y *= 1.28;
    float q = pow(pow(abs(e.x), 2.7) + pow(abs(e.y), 2.7), 1. / 2.7);
    vec2 so = e + vec2(-.10, .16); float sh = pow(pow(abs(so.x), 2.7) + pow(abs(so.y), 2.7), 1. / 2.7);
    col *= 1. - .30 * smoothstep(1.16, .86, sh);
    float in_ = smoothstep(1.0, .955, q);
    vec3 rock = mix(vec3(0.1600, 0.1800, 0.2000), vec3(0.3800, 0.4000, 0.4000), smoothstep(-.8, .9, e.y - e.x * .35 + (lumps - .5) * .8));
    rock *= .88 + .24 * smoothstep(.45, .55, face);
    float moss = smoothstep(.50, .66, mossy + -0.050 + .16 * (1. - q));
    rock = mix(rock, mix(vec3(0.2200, 0.3200, 0.1200), vec3(0.4600, 0.5500, 0.2000), tuftN), moss * .85);
    rock = mix(rock, vec3(.40, .55, .56), smoothstep(.82, .97, q) * .22);
    col = mix(col, rock, in_); d = mix(d, .25, in_);
  }
  return vec4(col, d);
}
void main() { vec4 c = bed(vUv * uSize); o = vec4(sqrt(c.rgb), c.a); }`;

/** One koi seen from above, snout at the left. */
export const SKIN_FS = `${HEAD}${NOISE}
in vec2 vUv; out vec4 o;
uniform int uKind; uniform float uSeed;
float blotch(vec2 q, float scale, float amount, float soft) {
  q += (vec2(noise(q * 9. + uSeed), noise(q * 9. + uSeed + 50.)) - .5) * .05;
  return smoothstep(-soft, soft, noise(q * scale * .8 + uSeed * 3.7) * .86 + noise(q * scale * 2. + uSeed) * .14 - 1. + amount);
}
void main() {
  float x = vUv.x, v = vUv.y * 2. - 1., av = abs(v);
  float wide = .1 * sqrt(clamp(x * 6., 0., 1.)) * mix(1., .3, smoothstep(.35, 1., x));
  vec2 q = vec2(x * .8, v * wide);          // physical position on the body
  float head = 1. - smoothstep(.185, .215, x + av * av * .03);
  vec3 white = vec3(.90, .88, .84), hi = mix(vec3(.72, .055, .025), vec3(.86, .17, .03), hash(vec2(uSeed, 2)));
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
  } else if (uKind == 2) { col = mix(vec3(.88, .42, .04), vec3(.93, .52, .08), fbm(q * 12.)); net = .1; }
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
  col *= 1. - body * rim * mix(.0, .16, net);
  col = mix(col, vec3(.40, .46, .50), body * rim * net * .2);
  col *= 1. + body * glint * .03;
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

// ---------------------------------------------------------------- every frame

/** Water surface as a height field. R height, G previous height, in world units. */
export const RIPPLE_FS = `${HEAD}
in vec2 vUv; out vec4 o;
uniform sampler2D uHeight;
uniform vec2 uWorldSize; uniform float uSpeed; uniform int uDrops;
uniform vec4 uSegment[10]; uniform vec2 uPush[10];

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), m = textureSize(uHeight, 0) - 1, lo = max(c - 1, ivec2(0)), hi = min(c + 1, m);
  vec2 h = texelFetch(uHeight, c, 0).rg;
  vec2 side = texelFetch(uHeight, ivec2(lo.x, c.y), 0).rg + texelFetch(uHeight, ivec2(hi.x, c.y), 0).rg
    + texelFetch(uHeight, ivec2(c.x, lo.y), 0).rg + texelFetch(uHeight, ivec2(c.x, hi.y), 0).rg;
  vec2 corner = texelFetch(uHeight, lo, 0).rg + texelFetch(uHeight, hi, 0).rg
    + texelFetch(uHeight, ivec2(lo.x, hi.y), 0).rg + texelFetch(uHeight, ivec2(hi.x, lo.y), 0).rg;
  // Diagonals included, so rings stay round.
  vec2 bend = (4. * side + corner - 20. * h) / 6.;
  float next = h.r + (h.r - h.g) * .9775 + .0525 * (bend.r - bend.g) + uSpeed * bend.r;
  next *= .99475;
  ivec2 e = min(c, m - c);
  float bank = 1. - clamp(float(min(e.x, e.y)) / 18., 0., 1.);
  next *= 1. - .12 * bank * bank * bank;
  vec2 p = vUv * uWorldSize;
  for (int i = 0; i < uDrops; i++) {
    vec2 a = uSegment[i].xy, ab = uSegment[i].zw - a, pa = p - a;
    float d = length(pa - ab * clamp(dot(pa, ab) / max(dot(ab, ab), 1e-8), 0., 1.)) / uPush[i].x;
    float push = uPush[i].y;
    if (uPush[i].x < 0.) {
      // A mouse trail: pieces cross-fade where they meet, so they add up to one even line.
      float r = -uPush[i].x, len = max(length(ab), 1e-5), along = dot(pa, ab) / len;
      d = abs(pa.x * ab.y - pa.y * ab.x) / (len * r);
      push *= smoothstep(-r, r, along) - smoothstep(-r, r, along - len);
    }
    next -= push * (1. - d * d) * exp(-d * d);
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
  {
    float w = 6.28318 * uWorld.z / 5000.;
    vec2 path = vec2(.70 + .16 * sin(w * 61.), .46 + .20 * sin(w * 97. + 1.));
    vec2 dir = normalize(vec2(.16 * 61. * cos(w * 61.) * uWorld.x, .20 * 97. * cos(w * 97. + 1.)) + 1e-3);
    vec2 mid = path * uWorld.xy, away = p - mid;
    if (dot(away, away) < .09) {
      for (float i = 0.; i < 11.; i++) {
        vec2 r = fract(sin(vec2(i * 12.99 + 1., i * 78.23 + 2.)) * 4375.85) - .5;
        vec2 at = mid + r * vec2(.40, .34) + .012 * vec2(sin(w * 900. + i * 2.), cos(w * 760. + i * 3.));
        float turn = (r.x + r.y) * .9 + .15 * sin(w * 700. + i);
        vec2 f = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * dir;
        vec2 e = vec2(dot(p - at, f), dot(p - at, vec2(-f.y, f.x)));
        e.y += .0022 * sin(w * 7000. + i * 2. - e.x * 160.) * smoothstep(.01, -.02, e.x);
        float along = (e.x + .022) / .040;
        float wide = along < .22 ? mix(.0048, .0010, along / .22) : .0046 * sqrt(max(0., 1. - pow((along - .72) / .5, 2.)));
        float m = step(0., along) * step(along, 1.) * smoothstep(wide + .0012, wide - .0006, abs(e.y));
        col = mix(col, vec3(.030, .085, .125), m * .85);
      }
    }
  }
  float murk = 1. - uWorld.w;
  float algae = texture(uNoise, p * .7).b * .6 + texture(uNoise, p * 2.6).a * .4;
  col = mix(col, vec3(.05, .085, .02) * (.6 + algae), smoothstep(.75 - murk * .5, 1.05 - murk * .45, algae) * murk * .95);
  float d = bed.a;
  vec3 T = exp(-absorbance() * d * 1.9);
  o = vec4(sqrt((col * underLight(p, d, shadeAt(p, d)) * T + scatter() * (1. - T)) * .33), 1);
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
    float flare = .021 + (.05 + .022 * uMove.x) * pow(s, .8) * 1.25;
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
      alpha *= mix(.95, .66 + .12 * ray, smoothstep(.0, .55, s));
    } else if (vPart == 2) {
      alpha = .62 * (1. - av * av) * smoothstep(0., .1, s) * (1. - smoothstep(.85, 1., s));
    } else {
      alpha = (1. - smoothstep(.82, 1., s)) * (1. - smoothstep(.86, 1., av)) * mix(.8, .36 + .2 * ray, s);
    }
  }
  float z = uFish.z * .34;
  vec3 light = underLight(vPos, z * .6, shadeAt(vPos, z * .7) * vec2(1, 0));
  float lit = max(0., dot(n, uDir.xyz)) / uDir.z;
  light *= .76 + .24 * mix(n.z, lit, .5);
  col *= light;
  vec3 h = normalize(uDir.xyz + vec3(0, 0, 1));
  col += (uKey.rgb * .05 + uAmbient.rgb * .03) * pow(max(0., dot(n, h)), 26.) * (.35 + metal) * (vPart == 0 ? 1. : 0.) * (1. - uFish.z * .6);
  vec3 T = exp(-absorbance() * z * 1.45);
  col = col * T + scatter() * (1. - T);
  o = vec4(sqrt(col * .33), alpha * uFish.w);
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
  if (aLook.x < 5.5) { slope = vec2(0); bob = 0.; }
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
    col = t.rgb / max(t.a, .004); col *= col; alpha = t.a * step(max(abs(vP.x), abs(vP.y)), 1.01);
    slope = (texture(uPlants, c, .8).rg - .5) * 2.4;
  } else {
    // Loose cherry petal: a cupped oval with a nick at the tip.
    vec2 q = vP * vec2(1., 1.25);
    float w = .74 * sqrt(max(0., 1. - q.x * q.x)) * (1. - .28 * q.x) - .22 * smoothstep(.6, 1., q.x) * (1. - smoothstep(0., .3, abs(q.y)));
    float e = w - abs(q.y);
    alpha = smoothstep(0., max(fwidth(q.y) * 1.6, .001), e);
    col = mix(vec3(0.9700, 0.7200, 0.7800), vec3(0.9200, 0.4800, 0.6000), smoothstep(.2, -1., q.x)) * (vLook.x > 7.5 ? vec3(1.05, 1.15, 1.1) : vec3(1));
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
    col *= .97 + .08 * side;
    col += (uSky.rgb * .02 + uKey.rgb * .01) * smoothstep(-.1, 1., side - slope.x * .4 - slope.y * .4);
  }
  col += (uKey.rgb * .02 * pow(max(0., dot(n, h)), 40.) + uSky.rgb * .022) * (leaf ? 1. : .3);
  if (leaf) col *= mix(1., .9, smoothstep(.7, 1., length(vP)));
  alpha *= smoothstep(0., .15, vLook.y);
  o = vec4(film(col), alpha);
}`;

/** Branches and flowers on the banks, swaying a little, with two paper lanterns glowing on top at night. */
export const BANK_FS = `${HEAD}${LIGHT}

in vec2 vUv; out vec4 o; uniform sampler2D uBank;
void main() {
  vec2 p = vUv * uWorld.xy;
  float w = 6.28318 * uWorld.z / 5000.;
  float sway = sin(w * 620. + p.x * 5.) * .0045 * smoothstep(.0, .35, p.y);
  vec4 b = texture(uBank, vUv + vec2(sway / uWorld.x, 0));
  vec3 c = b.rgb / max(b.a, .004); c *= c;
  c = film(c * (uAmbient.rgb + uKey.rgb * .82 + lantern(p) * .8));
  o = vec4(c, b.a);
  for (float i = 0.; i < 2.; i++) {
    vec2 d = p - lampAt(i); float a = .35 + i * .5 + .12 * sin(w * 240. + i * 3.);
    vec2 e = abs(mat2(cos(a), -sin(a), sin(a), cos(a)) * d);
    float box = length(max(e - .022, 0.)) + min(max(e.x, e.y) - .022, 0.) - .009;
    float on = smoothstep(.08, .22, uGlow.r);
    float halo = exp(-max(box, 0.) * 26.) * .55 * on;
    vec3 paper = mix(vec3(1., .74, .26), vec3(1., .97, .74), smoothstep(.0, -.030, box));
    paper *= 1. - .22 * smoothstep(.0025, .0008, min(e.x, e.y));
    float body = smoothstep(.0015, -.0015, box) * on;
    o = vec4(mix(o.rgb, vec3(1., .68, .28), halo * (1. - o.a * .5)), max(o.a, halo));
    o = mix(o, vec4(paper, 1), body);
  }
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
  vec2 breeze = ((w1.rg - .5) * .07 + (w2.gr - .5) * .025) * uCalm;
  vec2 slope = ripple + breeze;

  vec2 uv = clamp(vUv - slope * vec2(uWorld.y / uWorld.x, 1.) * .05, .001, .999);
  vec3 col = texture(uUnder, uv).rgb;
  col *= col * 3.;
  // Crests focus light on the bed, troughs spread it.
  col *= clamp(1. - curve * .016 * (.35 + .65 * uWorld.w), .55, 1.9);

  // Where a mirrored ray leaves the surface, as a slope across the sky.
  vec2 s = (p - uWorld.xy * .5) / CAM + 2. * slope;
  float foliage = texture(uNoise, s * .55 + vec2(.13, t * .0012)).b * .65 + texture(uNoise, s * 1.9 + vec2(t * .004, .4)).a * .35;
  vec3 mirror = uSky.rgb * vec3(2.3000, 1.9500, 2.1000) * mix(.35, 1.25, smoothstep(.44, .60, foliage));
  float grazing = length(s - vec2(0, -.35));
  float fresnel = .04 + .06 * pow(clamp(grazing, 0., 1.4), 1.6);
  float lily = texture(uShadow, vUv).r;
  col = mix(col, mirror, fresnel * (1. - lily * .5));

  // The moon stays in open water, clear of the branches, the pads and the level in the corner.
  vec2 toDisc = s - mix(uDisc.xy, vec2(uWorld.x * -.205, uWorld.y * .40) / CAM, uKey.w) - (breeze * 1.4 + ripple * 1.2) * uKey.w;
  float moon = uKey.w;
  float d = length(toDisc);
  float sun = exp(-d * d * 30.) * .08;
  // Thin, wide patches of facing water break the mirrored lights into glints.
  float glints = smoothstep(.36, .62, texture(uNoise, p * vec2(1.8, 5.) + vec2(t * .006, t * .014)).a);
  float disc = smoothstep(.030, .0265, d) * mix(1.0, 1.2, glints) + exp(-d * d * 500.) * .03 * glints + exp(-d * 12.) * .16;
  // Never blended: both are zero at the handover, and sun glare must not show around a rising moon.
  col += (moon > 0. ? vec3(.78, .86, 1.) * disc * moon : uKey.rgb * sun) * (1. - lily * .7);
  // The lantern is only a faint warm shimmer.
  vec2 lamp = s - uDisc.zw;
  col += uGlow.rgb * (exp(-dot(lamp * vec2(58, 32), lamp * vec2(58, 32))) * .07 * glints + exp(-dot(lamp * vec2(17, 13), lamp * vec2(17, 13))) * .0) * .0;
  // Slopes facing the light catch a thin highlight, which is what makes ripples read as wet.
  float facing = dot(ripple, normalize(uDir.xy + 1e-4));
  col += (uSky.rgb * .30 + uKey.rgb * .08) * smoothstep(.03, .42, facing);
  col *= 1. - .11 * smoothstep(.03, .42, -facing);

  vec2 q = vUv - .5;
  col *= 1. - dot(q, q) * .16;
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
