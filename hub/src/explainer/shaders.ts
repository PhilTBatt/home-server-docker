const common = `precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;

const sliceGlsl = `
uniform vec4 uSlice;
uniform vec3 uSliceAxis;
uniform float uCuts;
float beyond(vec3 world) { return uCuts * uSlice.w * (uSlice.x - dot(world, uSliceAxis)) * uSlice.z; }
`;

const placeGlsl = `
uniform mat4 uModel;
#ifdef COIL
in vec2 position;
uniform vec3 uFrom;
uniform vec3 uTo;
uniform vec3 uCoil;
const float turnAll = 6.28318530718;
vec3 frameX, frameY, frameZ;
float rise(float u) {
  float flat_ = 1.0 / uCoil.z;
  float inner = clamp((u - flat_) / (1.0 - 2.0 * flat_), 0.0, 1.0);
  float ends = uCoil.y * 2.0;
  float all = length(uTo - uFrom);
  return u < flat_ ? ends * (u / flat_) : u > 1.0 - flat_ ? all - ends * ((1.0 - u) / flat_) : ends + (all - 2.0 * ends) * inner;
}
vec3 wireAt(float u) {
  float angle = u * uCoil.z * turnAll;
  return uFrom + frameZ * rise(u) + (frameX * cos(angle) + frameY * sin(angle)) * (uCoil.x - uCoil.y);
}
void place(out vec3 world, out vec3 normal) {
  frameZ = normalize(uTo - uFrom);
  frameX = normalize(abs(frameZ.x) > 0.9 ? cross(frameZ, vec3(0.0, 1.0, 0.0)) : cross(frameZ, vec3(1.0, 0.0, 0.0)));
  frameY = cross(frameZ, frameX);
  float angle = position.x * uCoil.z * turnAll;
  vec3 outward = frameX * cos(angle) + frameY * sin(angle);
  vec3 along = normalize(wireAt(min(1.0, position.x + 0.002)) - wireAt(max(0.0, position.x - 0.002)));
  vec3 side = normalize(cross(along, outward));
  vec3 up = cross(side, along);
  normal = up * cos(position.y) + side * sin(position.y);
  world = wireAt(position.x) + normal * uCoil.y;
}
#else
in vec3 position;
in vec3 normal;
#endif
`;

export const partVertex = `#version 300 es
${common}
${placeGlsl}
uniform mat4 uSeen;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vNormal;
void main() {
#ifdef COIL
  vec3 world;
  vec3 facing;
  place(world, facing);
  vLocal = vec3(position.x, position.y, 0.0);
  vNormal = facing;
  vWorld = world;
#else
  vLocal = position;
  vNormal = normal;
  vWorld = (uModel * vec4(position, 1.0)).xyz;
#endif
  gl_Position = uSeen * vec4(vWorld, 1.0);
}
`;

export const shadeVertex = `#version 300 es
${common}
${placeGlsl}
uniform mat4 uSeen;
out vec3 vWorld;
void main() {
#ifdef COIL
  vec3 facing;
  place(vWorld, facing);
#else
  vWorld = (uModel * vec4(position, 1.0)).xyz;
#endif
  gl_Position = uSeen * vec4(vWorld, 1.0);
}
`;

export const shadeFragment = `#version 300 es
${common}
${sliceGlsl}
in vec3 vWorld;
layout(location = 0) out vec4 colour;
void main() {
  if (beyond(vWorld) > 0.0) discard;
  colour = vec4(0.0);
}
`;

const noiseGlsl = `
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise1(float x) { float i = floor(x); float f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f) * 2.0 - 1.0; }
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

const lightGlsl = `
#define LIGHTS 5
uniform vec3 uLightAt[LIGHTS];
uniform vec3 uLightX[LIGHTS];
uniform vec3 uLightY[LIGHTS];
uniform vec3 uLightGlow[LIGHTS];
uniform vec3 uCentre;
uniform float uReach;
uniform vec3 uEye;
uniform highp sampler2DShadow uShadeA;
uniform highp sampler2DShadow uShadeB;
uniform mat4 uSunA;
uniform mat4 uSunB;
uniform vec3 uWayA;
uniform vec3 uWayB;
uniform vec4 uShade;
uniform float uTurn;
uniform vec3 uFloor;
uniform vec3 uBack;

float soft(float x, float half_, float blur) { float b = blur * 1.45; return smoothstep(-b, b, x + half_) - smoothstep(-b, b, x - half_); }

vec3 panel(int which, vec3 from, vec3 way, float spread) {
  vec3 x = uLightX[which];
  vec3 y = uLightY[which];
  float lx = length(x);
  float ly = length(y);
  vec3 ux = x / lx;
  vec3 uy = y / ly;
  vec3 facing = cross(ux, uy);
  vec3 to = uLightAt[which] - from;
  float down = dot(way, facing);
  float dist = dot(to, facing);
  float t = dist / (abs(down) < 1e-4 ? 1e-4 : down);
  if (t <= 0.0) return vec3(0.0);
  vec3 hit = way * t - to;
  float px = dot(hit, ux);
  float py = dot(hit, uy);
  float blur = (0.05 * min(lx, ly)) + t * spread;
  float body = soft(px, lx, blur) * soft(py, ly, blur);
  float core = 1.0 - 0.32 * min(1.0, (px * px) / (lx * lx) + (py * py) / (ly * ly));
  return uLightGlow[which] * body * core;
}

uniform float uGroundAt;

vec3 dome(vec3 way, float spread, vec3 from) {
  float up = way.z;
  float edge = 0.14 + spread;
  float down = min(way.z, -0.02);
  vec2 hit = from.xy + way.xy * (max(from.z - uGroundAt, 0.0) / -down) - uCentre.xy;
  float off = length(hit - vec2(0.12, 0.10) * uReach) / uReach;
  float pool = exp(-off * off / (2.6 + spread * 3.0));
  float under = smoothstep(0.0, 0.62 + spread, length(hit) / uReach);
  vec3 floor_ = uFloor * mix(0.5, 5.4, pool) * mix(0.42, 1.0, under);
  float front = 0.5 + 0.5 * dot(way, vec3(0.42, -0.86, 0.29));
  vec3 low = uBack * (1.1 + 3.2 * front * front);
  vec3 high = uBack * (0.5 + 0.9 * front);
  vec3 sky = mix(low, high, smoothstep(0.0, 0.9 + spread, up));
  return mix(floor_, sky, smoothstep(-edge, edge, up));
}

vec3 glowFrom(int which, vec3 from, vec3 normal) {
  vec3 to = uLightAt[which] - from;
  float far2 = dot(to, to);
  vec3 way = to / sqrt(far2);
  vec3 face = cross(uLightX[which], uLightY[which]);
  float area = 4.0 * length(face);
  float lit = max(0.0, (dot(normal, way) + 0.18) / 1.18);
  return uLightGlow[which] * area * lit * abs(dot(normalize(face), way)) / (3.14159 * far2 + area * 0.5);
}

const vec2 disc[12] = vec2[12](vec2(-0.326, -0.406), vec2(-0.840, -0.074), vec2(-0.696, 0.457), vec2(-0.203, 0.621), vec2(0.962, -0.195), vec2(0.473, -0.480), vec2(0.519, 0.767), vec2(0.185, -0.893), vec2(0.507, 0.064), vec2(0.896, 0.412), vec2(-0.322, -0.933), vec2(-0.792, -0.598));

float shadeOn(highp sampler2DShadow map, mat4 sun, vec3 way, vec3 from, vec3 normal, float wide, float texel) {
  float lean = clamp(1.0 - dot(normal, way), 0.0, 1.0);
  vec4 at = sun * vec4(from + normal * uShade.z * (1.0 + 2.5 * lean + wide * 0.35), 1.0);
  vec3 p = at.xyz * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float turn = uTurn + 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float c = cos(turn);
  float s = sin(turn);
  mat2 spin = mat2(c, s, -s, c);
  float sum = 0.0;
  int taps = int(uShade.w);
  for (int k = 0; k < taps; k++) sum += textureLod(map, vec3(p.xy + spin * disc[k] * wide * texel, p.z - 0.0004), 0.0);
  return sum / float(taps);
}
`;

const lookGlsl = `
uniform vec4 uSweep;
uniform vec3 uSweepWay;
uniform float uLook;
uniform float uLooked;
float frontAt(vec3 world) { return dot(world, uSweepWay) - uSweep.x; }
float technical(vec3 world) { return mix(uLook, uLooked, smoothstep(-uSweep.y, uSweep.y, frontAt(world))); }
vec3 seam(vec3 world) { float off = frontAt(world) / uSweep.z; return uSweep.w * vec3(0.45, 0.85, 1.3) * exp(-off * off); }
`;

export const partFragment = `#version 300 es
${common}
${sliceGlsl}
${noiseGlsl}
${lightGlsl}
${lookGlsl}
in vec3 vWorld;
in vec3 vLocal;
in vec3 vNormal;
uniform mat4 uModel;
uniform vec3 uColour;
uniform vec3 uInside;
uniform vec4 uMetal;
uniform vec4 uGrain;
uniform vec4 uGrainInfo;
uniform vec3 uCalm;
uniform float uLit;
uniform float uMute;
uniform float uGlass;
uniform float uSeenBy;
uniform float uKind;
uniform float uUnit;
uniform float uPixel;
uniform float uHatch;
uniform float uFine;
uniform vec4 uTechLight;
uniform sampler2D uBook;
uniform vec4 uBookLow;
uniform vec4 uBookSize;
uniform float uBevel;
layout(location = 0) out vec4 colour;

vec4 leaf(int at) { return texelFetch(uBook, ivec2(at % 512, at / 512), 0); }

float nearestEdge(vec3 p, out vec3 lean, out float hollow) {
  float best = 1e6;
  lean = vec3(0.0, 0.0, 1.0);
  hollow = 0.0;
  if (uBookSize.w < 0.5) return best;
  vec3 at = floor((p - uBookLow.xyz) / uBookLow.w);
  at = clamp(at, vec3(0.0), uBookSize.xyz - 1.0);
  int cell = int((at.z * uBookSize.y + at.y) * uBookSize.x + at.x);
  vec4 pair = leaf(cell / 2);
  vec2 held = (cell % 2) == 0 ? pair.xy : pair.zw;
  int from = int(held.x);
  int count = int(held.y);
  for (int k = 0; k < count; k++) {
    vec4 a = leaf(from + k * 3);
    vec4 b = leaf(from + k * 3 + 1);
    vec4 c = leaf(from + k * 3 + 2);
    vec3 start = a.xyz;
    vec3 along = vec3(b.zw, c.x) - start;
    float t = clamp(dot(p - start, along) / dot(along, along), 0.0, 1.0);
    float off = length(p - start - along * t);
    if (off < best) {
      best = off;
      vec3 m = mix(vec3(a.w, b.xy), c.yzw, t);
      float size = length(m);
      hollow = step(1.5, size);
      lean = m / size;
    }
  }
  return best;
}

void main() {
  float past = beyond(vWorld);
  if (past > 0.0) discard;
  vec3 look = vWorld - uEye;
  float far = length(look);
  look /= far;
#ifdef CAP
  bool near_ = false;
#else
  bool near_ = gl_FrontFacing;
#endif
  bool capped = !near_ && uCuts * uSlice.w > 0.5;
  vec3 world = vWorld;
  vec3 local = vLocal;
  mat3 turn = mat3(uModel);
  float pixel = uPixel * far;
  vec3 facing;
  float edge = 1e6;
  float hollow = 0.0;
  if (capped) {
    vec3 out_ = uSliceAxis * -uSlice.z;
    float t = (uSlice.x - dot(uEye, uSliceAxis)) / dot(look, uSliceAxis);
    world = uEye + look * t;
    far = t;
    facing = out_;
  } else {
#ifdef COIL
    facing = normalize(vNormal);
#else
    vec3 lean;
    vec3 flat_ = normalize(vNormal);
    edge = nearestEdge(local, lean, hollow);
    float round_ = max(uBevel, pixel * 0.9 * (1.0 - hollow));
    if (edge < round_) flat_ = normalize(mix(lean, flat_, clamp(edge / round_, 0.0, 1.0)));
    facing = normalize(turn * flat_);
#endif
    if (!near_) facing = -facing;
  }
  float tech = technical(world);
  vec3 view = -look;
  vec3 shaded = vec3(0.0);
  float shadeA = shadeOn(uShadeA, uSunA, uWayA, world, facing, uShade.x, 1.0 / float(textureSize(uShadeA, 0).x));
  float shadeB = shadeOn(uShadeB, uSunB, uWayB, world, facing, uShade.y, 1.0 / float(textureSize(uShadeB, 0).x));

  if (tech < 0.995) {
    vec3 base = capped ? uInside : uColour;
    float metal = uMetal.x;
    float rough = uMetal.y;
    float coat = uMetal.z;
    float bump = uMetal.w;
    vec3 n = facing;
    vec3 streak = vec3(0.0);
    float spread = 0.0;
    vec3 fine = (capped ? world : local) / uUnit;
    float px = pixel / uUnit;
    if (capped) {
      vec3 side = normalize(cross(uSliceAxis, vec3(0.31, 0.77, 0.55)));
      float s = dot(fine, side);
      float fade = clamp(1.4 - px * 9.0, 0.0, 1.0);
      streak = cross(uSliceAxis, side);
      n = normalize(n + side * (noise1(s * 9.0) * 0.05 + noise1(s * 31.0) * 0.05 * fade));
      streak = side;
      spread = 0.16;
      rough = max(rough, 0.3);
#ifndef COIL
    } else if (uGrain.w > 0.5) {
      vec3 axis = uGrain.xyz;
      vec3 flat_ = normalize(vNormal);
      float along = dot(fine, axis);
      vec3 off = fine - axis * along;
      float s;
      vec3 way;
      if (uGrain.w < 1.5) {
        float end = step(0.8, abs(dot(flat_, axis)));
        s = mix(along, length(off), end);
        way = mix(axis, normalize(off + 1e-5), end);
      } else {
        vec3 across = normalize(cross(axis, flat_) + 1e-5);
        s = dot(fine, across);
        way = across;
      }
      float fadeA = clamp(1.5 - px * uGrainInfo.x * 1.4, 0.0, 1.0);
      float fadeB = clamp(1.5 - px * uGrainInfo.x * 5.0, 0.0, 1.0);
      float cut = noise1(s * uGrainInfo.x) * 0.55 * fadeA + noise1(s * uGrainInfo.x * 3.7 + 9.0) * 0.45 * fadeB + noise1(s * uGrainInfo.x * 0.23) * 0.16;
      way = normalize(turn * way);
      n = normalize(n + way * cut * uGrainInfo.y);
      streak = way;
      spread = uGrainInfo.z;
#endif
    }
    if (uKind > 0.5 && uKind < 1.5 && !capped) {
      float layer = 0.2;
      float h = fine.z / layer;
      float fade = clamp(1.6 - px / layer * uFine, 0.0, 1.0);
      vec3 flat_ = normalize(vNormal);
      float wall = 1.0 - smoothstep(0.5, 0.85, abs(flat_.z));
      float wave = fract(h) * 2.0 - 1.0;
      n = normalize(n + turn * vec3(0.0, 0.0, 1.0) * (wave * abs(wave) * 0.62 * fade + (hash1(floor(h)) - 0.5) * 0.06) * wall);
      float lane = dot(fine, normalize(vec3(1.0, 1.0, 0.0))) / 0.42;
      float laneWave = fract(lane) * 2.0 - 1.0;
      n = normalize(n + turn * normalize(vec3(1.0, 1.0, 0.0)) * laneWave * abs(laneWave) * 0.3 * clamp(1.6 - px / 0.42 * uFine, 0.0, 1.0) * (1.0 - wall));
      base *= 1.0 - 0.10 * wall * fade * (1.0 - abs(wave));
      base *= 0.97 + 0.06 * hash1(floor(h) + 3.0) * wall;
    } else if (uKind > 1.5 && uKind < 2.5) {
      vec3 q = fine / 9.0 + vec3(0.0, noise3(fine * vec3(0.004, 0.02, 0.02)) * 2.0, 0.0);
      float ring = noise3(q * vec3(0.10, 1.9, 1.9)) * 7.0;
      float line = abs(fract(ring) - 0.5) * 2.0;
      float pore = noise3(fine * vec3(0.10, 2.2, 2.2));
      base *= 0.72 + 0.34 * line + 0.18 * (pore - 0.5);
      rough = clamp(rough + (pore - 0.5) * 0.16, 0.2, 0.9);
    } else if (uKind > 2.5 && uKind < 3.5) {
      float fade = clamp(1.4 - px * 1.2, 0.0, 1.0);
      vec2 weave = vec2(sin(fine.x * 5.2 + sin(fine.z * 5.2)), sin(fine.z * 5.2 + sin(fine.x * 5.2)));
      base *= 1.0 - 0.28 * fade * (0.5 + 0.5 * weave.x * weave.y);
    }
    if (bump > 0.0) {
      float fade = clamp(1.4 - px * 7.0, 0.0, 1.0);
      n = normalize(n + (vec3(noise3(fine * 7.0), noise3(fine * 7.0 + 17.0), noise3(fine * 7.0 + 41.0)) - 0.5) * bump * fade);
    }
    float smudge = noise3(fine * 0.45 + 5.0) * 0.6 + noise3(fine * 1.7) * 0.4 - 0.5;
    rough = clamp(rough + smudge * 0.06 * metal + smudge * 0.04, 0.06, 1.0);
    if (dot(n, view) < 0.02) n = normalize(n + view * (0.03 - dot(n, view)));
    float open = mix(0.22, 1.0, shadeB);
    float crease = hollow > 0.5 ? mix(0.55, 1.0, clamp(edge / (uBevel * 2.5), 0.0, 1.0)) : 1.0;
    float wear = hollow < 0.5 ? 1.0 - clamp(edge / (uBevel * 1.6), 0.0, 1.0) : 0.0;
    float r2 = rough * rough;
    vec3 f0 = mix(vec3(0.045), base, metal);
    float nv = max(dot(n, view), 0.0);
    vec3 fresnel = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
    vec3 shine = vec3(0.0);
    vec3 bright = vec3(0.0);
    int rays = spread > 0.0 ? 3 : 1;
    for (int k = 0; k < rays; k++) {
      vec3 m = rays == 1 ? n : normalize(n + streak * (float(k) - 1.0) * spread);
      float weight = rays == 1 ? 1.0 : (k == 1 ? 0.46 : 0.27);
      vec3 r = reflect(look, m);
      float dip = smoothstep(-0.35, 0.25, dot(r, facing));
      vec3 from = world;
      bright += panel(0, from, r, r2 * 0.95) * weight * dip;
      for (int l = 1; l < LIGHTS; l++) shine += panel(l, from, r, r2 * 0.95) * weight * dip;
      shine += dome(r, r2, from) * weight * dip;
    }
    vec3 around = base * (uBack * 0.8 + vec3(0.05)) * metal;
    shine = mix(around, shine, open * crease) + bright * mix(0.16, 1.0, shadeA) * mix(0.55, 1.0, open);
    vec3 soft_ = glowFrom(0, world, n) * shadeA;
    for (int l = 1; l < LIGHTS; l++) soft_ += glowFrom(l, world, n) * open;
    soft_ += (uBack * 1.2 + uFloor * 0.35 * (0.6 - 0.4 * n.z)) * open;
    vec3 diffuse = base * (1.0 - metal) * soft_ * crease * (1.0 - fresnel);
    shaded = diffuse + shine * fresnel * (1.0 + 0.12 * wear * metal);
    if (coat > 0.0) {
      vec3 r = reflect(look, normalize(mix(facing, n, 0.4)));
      vec3 gloss = panel(0, world, r, 0.012) * mix(0.3, 1.0, shadeA) + dome(r, 0.05, world) * open;
      for (int l = 1; l < LIGHTS; l++) gloss += panel(l, world, r, 0.012);
      shaded = shaded + gloss * coat * (0.04 + 0.96 * pow(1.0 - max(dot(facing, view), 0.0), 5.0));
    }
    shaded += base * uLit * 0.10 * (0.4 + soft_);
  }

  float lines = 0.0;
  vec3 drawn = vec3(0.0);
  float alpha = uSeenBy;
  if (tech > 0.005) {
    float weight = dot(uCalm, vec3(0.3, 0.55, 0.15));
    vec3 calm = mix(uCalm, mix(mix(vec3(weight), uCalm, 0.30), vec3(0.15, 0.20, 0.28), 0.46), uMute * (1.0 - uLit));
    float facingUs = max(dot(facing, view), 0.0);
    float lamp = 0.5 + 0.5 * dot(facing, uTechLight.xyz);
    float tone = mix(0.50, 1.06, lamp * lamp * 0.55 + lamp * 0.45) * mix(0.72, 1.0, shadeB) * mix(0.90, 1.0, shadeA);
    drawn = calm * tone;
    drawn += calm * uLit * 0.16;
    float rim = pow(1.0 - facingUs, 3.0);
    drawn = mix(drawn, calm * 0.5 + vec3(0.10, 0.14, 0.2), rim * 0.35);
    if (capped) {
      vec3 u = abs(uSliceAxis.z) > 0.5 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 0.0, 1.0), uSliceAxis));
      vec3 v = cross(uSliceAxis, u);
      vec2 flat2 = vec2(dot(world, u), dot(world, v));
      float gap = uTechLight.w;
      float s = (flat2.x + flat2.y * uHatch) / (gap * 1.41421);
      float off = abs(fract(s) - 0.5) * gap * 1.41421 * 0.7071;
      float hair = 1.0 - smoothstep(pixel * 0.35, pixel * 1.35, off);
      drawn = calm * 1.02 + calm * uLit * 0.12;
      drawn = mix(drawn, drawn * 0.62, hair * 0.75 * clamp(1.6 - pixel / gap * 5.0, 0.0, 1.0));
    }
    float thick = pixel * 0.62;
    lines = 1.0 - smoothstep(thick, thick + pixel, edge);
    lines *= mix(1.0, 0.5, hollow);
    vec3 ink = mix(calm * 1.5 + vec3(0.16, 0.2, 0.26), vec3(0.86, 0.93, 1.0), 0.35 + 0.3 * uLit);
    drawn = mix(drawn, ink, lines * mix(0.75, 0.9, uLit) * (1.0 - 0.45 * uMute * (1.0 - uLit)));
    float pane = 0.035 + 0.30 * pow(1.0 - facingUs, 2.6) + lines * 0.42;
    alpha *= mix(1.0, mix(1.0, clamp(pane, 0.0, 1.0), uGlass), tech);
    drawn = mix(drawn, mix(calm * 0.7 + vec3(0.12, 0.2, 0.32), ink, lines), uGlass * 0.8);
  }
  if (tech < 0.995 && uGlass > 0.0) {
    float facingUs = max(dot(facing, view), 0.0);
    alpha = mix(alpha, uSeenBy * mix(1.0, clamp(0.10 + 0.55 * pow(1.0 - facingUs, 2.2) + max(shaded.r, max(shaded.g, shaded.b)) * 0.12, 0.0, 1.0), uGlass), 1.0 - tech);
  }
  if (uKind > 3.5 && tech < 0.995) {
    float facingUs = max(dot(facing, view), 0.0);
    alpha *= mix(clamp(0.16 + 0.7 * pow(1.0 - facingUs, 2.0) + max(shaded.r, max(shaded.g, shaded.b)) * 0.3, 0.0, 1.0), 0.45, tech);
  }
  vec3 all = mix(shaded, drawn, tech) + seam(world) * (0.35 + 0.65 * uSeenBy);
  colour = vec4(all * alpha, alpha);
}
`;

export const floorVertex = `#version 300 es
${common}
in vec3 position;
uniform mat4 uSeen;
uniform float uGround;
uniform vec3 uCentre;
uniform float uReach;
out vec3 vWorld;
void main() {
  vWorld = vec3(uCentre.xy + position.xy * uReach * 40.0, uGround);
  gl_Position = uSeen * vec4(vWorld, 1.0);
}
`;

const backGlsl = `
uniform vec4 uScreen;
vec3 backAt(vec2 at, float tech) {
  vec2 p = (at - vec2(0.5, 0.56)) * vec2(uScreen.x / uScreen.y, 1.0);
  float r = length(p * vec2(0.72, 1.0));
  vec3 real = uBack * mix(1.75, 0.34, smoothstep(0.0, 1.05, r));
  vec3 calm = mix(vec3(0.030, 0.052, 0.090), vec3(0.0075, 0.013, 0.026), smoothstep(0.05, 1.05, r));
  return mix(real, calm, tech);
}
`;

export const floorFragment = `#version 300 es
${common}
${noiseGlsl}
${lightGlsl}
${lookGlsl}
${backGlsl}
in vec3 vWorld;
uniform float uUnit;
uniform float uPixel;
uniform float uGloss;
layout(location = 0) out vec4 colour;
void main() {
  vec3 look = vWorld - uEye;
  float far = length(look);
  look /= far;
  float tech = technical(vWorld);
  vec3 n = vec3(0.0, 0.0, 1.0);
  float shadeA = shadeOn(uShadeA, uSunA, uWayA, vWorld, n, uShade.x * 1.5, 1.0 / float(textureSize(uShadeA, 0).x));
  float shadeB = shadeOn(uShadeB, uSunB, uWayB, vWorld, n, uShade.y * 1.3, 1.0 / float(textureSize(uShadeB, 0).x));
  vec2 screen = gl_FragCoord.xy / uScreen.xy;
  float px = uPixel * far / uUnit;
  float away = length(vWorld.xy - uCentre.xy) / uReach;
  vec3 real = vec3(0.0);
  if (tech < 0.998) {
    vec3 fine = vWorld / uUnit;
    float grain = (noise3(fine * 3.1) - 0.5) * clamp(1.4 - px * 2.4, 0.0, 1.0);
    vec3 light = glowFrom(0, vWorld, n) * mix(0.10, 1.0, shadeA);
    for (int l = 1; l < LIGHTS; l++) light += glowFrom(l, vWorld, n) * mix(0.28, 1.0, shadeB);
    light += uBack * mix(0.3, 1.3, shadeB);
    real = uFloor * (1.0 + grain * 0.16) * light;
    vec3 r = reflect(look, n);
    float fresnel = 0.018 + 0.5 * pow(1.0 - max(dot(-look, n), 0.0), 4.0);
    vec3 sheen = panel(0, vWorld, r, 0.24) * shadeA + dome(r, 0.4, vWorld) * mix(0.3, 1.0, shadeB);
    for (int l = 1; l < LIGHTS; l++) sheen += panel(l, vWorld, r, 0.24) * mix(0.2, 1.0, shadeB);
    real += sheen * fresnel * uGloss;
    real = mix(real, backAt(screen, 0.0), smoothstep(2.2, 7.5, away));
  }
  vec3 calmBack = backAt(screen, 1.0);
  vec2 rule = abs(fract(vWorld.xy / (uReach * 0.25)) - 0.5) * uReach * 0.25;
  float hair = 1.0 - smoothstep(uPixel * far * 0.3, uPixel * far * 1.3, min(rule.x, rule.y));
  vec3 calm = calmBack * mix(0.52, 1.0, shadeB) * mix(0.82, 1.0, shadeA) + vec3(0.05, 0.10, 0.18) * hair * 0.34 * (1.0 - smoothstep(1.0, 3.6, away));
  colour = vec4(mix(real, calm, tech) + seam(vWorld) * 0.5 * (1.0 - smoothstep(1.4, 3.4, away)), 1.0);
}
`;

export const fullVertex = `#version 300 es
${common}
in vec3 position;
out vec2 vAt;
void main() {
  vAt = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const backFragment = `#version 300 es
${common}
uniform vec3 uBack;
${backGlsl}
uniform vec2 uBackSweep;
uniform float uLook;
uniform float uLooked;
in vec2 vAt;
layout(location = 0) out vec4 colour;
void main() {
  float tech = mix(uLook, uLooked, smoothstep(-uBackSweep.y, uBackSweep.y, (vAt.x - 0.5) * 2.0 + (vAt.y - 0.5) * 0.64 * uScreen.y / uScreen.x - uBackSweep.x));
  colour = vec4(backAt(vAt, tech), 1.0);
}
`;

export const addFragment = `#version 300 es
${common}
uniform sampler2D uFrom;
uniform float uShare;
in vec2 vAt;
layout(location = 0) out vec4 colour;
void main() { colour = vec4(min(textureLod(uFrom, vAt, 0.0).rgb, vec3(40.0)) * uShare, uShare); }
`;

export const smallFragment = `#version 300 es
${common}
uniform sampler2D uFrom;
uniform vec2 uStep;
uniform float uFloorAt;
in vec2 vAt;
layout(location = 0) out vec4 colour;
void main() {
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int k = -4; k <= 4; k++) {
    float weight = exp(-float(k * k) / 7.0);
    vec3 one = textureLod(uFrom, vAt + uStep * float(k), 0.0).rgb;
    one = max(one - uFloorAt, 0.0);
    sum += min(one, vec3(12.0)) * weight;
    all += weight;
  }
  colour = vec4(sum / all, 1.0);
}
`;

export const showFragment = `#version 300 es
${common}
uniform sampler2D uFrom;
uniform sampler2D uBloom;
uniform float uGlow;
uniform float uFade;
uniform float uExposure;
uniform float uFrame;
uniform float uTechNow;
uniform vec4 uScreen;
in vec2 vAt;
layout(location = 0) out vec4 colour;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 film(vec3 x) {
  x = max(x, 0.0);
  mat3 into = mat3(0.842479, 0.0423303, 0.0423757, 0.0784336, 0.878468, 0.0784336, 0.0792237, 0.0791661, 0.879142);
  mat3 back = mat3(1.19688, -0.0528969, -0.0529716, -0.0980209, 1.15190, -0.0980434, -0.0990297, -0.0989612, 1.15107);
  x = into * x;
  x = clamp((log2(max(x, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  float grey = dot(x, vec3(0.2126, 0.7152, 0.0722));
  x = pow(max(x, 0.0), vec3(1.16));
  x = grey + (x - grey) * 1.22;
  return clamp(back * x, 0.0, 1.0);
}
void main() {
  vec3 seen = textureLod(uFrom, vAt, 0.0).rgb;
  seen += textureLod(uBloom, vAt, 0.0).rgb * uGlow;
  vec2 p = (vAt - 0.5) * vec2(uScreen.x / uScreen.y, 1.0);
  float dim = 1.0 - 0.30 * smoothstep(0.35, 1.1, length(p));
  seen *= mix(dim, 1.0, uTechNow * 0.6) * uExposure;
  vec3 real = film(seen * 1.0);
  vec3 calm = pow(clamp(seen, 0.0, 1.0), vec3(1.0 / 2.2));
  vec3 out_ = mix(real, calm, uTechNow) * uFade;
  float grain = hash(gl_FragCoord.xy + uFrame * 17.0) - 0.5;
  out_ += grain * mix(0.018, 0.006, uTechNow);
  colour = vec4(out_, 1.0);
}
`;

export const faceVertex = `#version 300 es
${common}
in vec3 position;
uniform mat4 uModel;
uniform mat4 uSeen;
uniform vec3 uCorner;
uniform vec3 uAcross;
uniform vec3 uUp;
out vec2 vAt;
out vec3 vWorld;
void main() {
  vAt = position.xy * 0.5 + 0.5;
  vWorld = (uModel * vec4(uCorner + uAcross * vAt.x + uUp * vAt.y, 1.0)).xyz;
  gl_Position = uSeen * vec4(vWorld, 1.0);
}
`;

export const faceFragment = `#version 300 es
${common}
${lightGlsl}
${lookGlsl}
in vec2 vAt;
in vec3 vWorld;
uniform mat4 uModel;
uniform vec3 uAcross;
uniform vec3 uUp;
uniform sampler2D uOld;
uniform sampler2D uNew;
uniform float uSwept;
uniform float uSeenBy;
uniform float uGlass;
layout(location = 0) out vec4 colour;
void main() {
  float tech = technical(vWorld);
  vec3 a = pow(textureLod(uOld, vAt, 0.0).rgb, vec3(2.2));
  vec3 b = pow(textureLod(uNew, vAt, 0.0).rgb, vec3(2.2));
  vec3 lit = mix(a, b, uSwept);
  vec3 n = normalize(mat3(uModel) * cross(uAcross, uUp));
  vec3 look = normalize(vWorld - uEye);
  if (dot(n, look) > 0.0) n = -n;
  vec3 r = reflect(look, n);
  vec3 sheen = dome(r, 0.02, vWorld);
  for (int l = 0; l < LIGHTS; l++) sheen += panel(l, vWorld, r, 0.01);
  float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-look, n), 0.0), 5.0);
  vec3 real = lit * 1.15 + sheen * fresnel * 0.5;
  float alpha = uSeenBy * mix(1.0, 0.55, uGlass);
  colour = vec4((mix(real, lit * 1.02, tech) + seam(vWorld) * 0.4) * alpha, alpha);
}
`;
