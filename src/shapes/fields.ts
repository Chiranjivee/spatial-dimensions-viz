/**
 * Solids described by a distance estimate rather than by corners. The GPU
 * marches rays through the 3D slice of each one, so they have no projection,
 * only a cross-section.
 *
 * Every snippet defines `float de(vec4 p, out float trap)`: a lower bound on
 * the distance from p to the solid, and a 0–1 value used for colour.
 */
export const FIELD_GLSL: Record<string, string> = {
  julia: /* glsl */ `
    float de(vec4 q, out float trap) {
      float d2 = 1.0, m2 = dot(q, q);
      trap = 1e3;
      for (int i = 0; i < 12; i++) {
        d2 *= 4.0 * m2;
        q = vec4(q.x * q.x - dot(q.yzw, q.yzw), 2.0 * q.x * q.yzw) + uF[0];
        m2 = dot(q, q);
        trap = min(trap, m2);
        if (m2 > 256.0) break;
      }
      trap = sqrt(trap);
      return 0.25 * sqrt(m2 / d2) * log(m2);
    }`,
  juliabrot: /* glsl */ `
    vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
    float de(vec4 p, out float trap) {
      vec2 z = p.xy, c = p.zw - vec2(0.45, 0.0), dz = vec2(1.0, 0.0), dc = vec2(0.0);
      float m2 = dot(z, z);
      trap = 1e3;
      for (int i = 0; i < 22; i++) {
        dz = 2.0 * cmul(z, dz);
        dc = 2.0 * cmul(z, dc) + vec2(1.0, 0.0);
        z = cmul(z, z) + c;
        m2 = dot(z, z);
        trap = min(trap, m2);
        if (m2 > 256.0) break;
      }
      trap = sqrt(trap);
      return 0.25 * sqrt(m2 / (dot(dz, dz) + dot(dc, dc))) * log(m2);
    }`,
  sponge: /* glsl */ `
    float de(vec4 p, out float trap) {
      vec4 b = abs(p) - 1.0;
      float d = min(max(max(b.x, b.y), max(b.z, b.w)), 0.0) + length(max(b, 0.0));
      float s = 1.0;
      trap = 0.0;
      for (int i = 0; i < 5; i++) {
        if (float(i) >= uF[0].x) break;
        vec4 a = mod(p * s, 2.0) - 1.0;
        s *= 3.0;
        vec4 r = abs(1.0 - 3.0 * abs(a));
        float lo = max(min(r.x, r.y), min(r.z, r.w)), hi = min(max(r.x, r.y), max(r.z, r.w));
        float c = ((uF[0].y > 0.5 ? min(lo, hi) : max(lo, hi)) - 1.0) / s;
        if (c > d) { d = c; trap = (float(i) + 1.0) * 0.2; }
      }
      return d;
    }`,
  tiger: /* glsl */ `
    float de(vec4 p, out float trap) {
      vec2 a = vec2(length(p.xy) - uF[0].x, length(p.zw) - uF[0].y);
      trap = atan(p.y, p.x) / 6.2831853 + 0.5;
      return length(a) - uF[0].z;
    }`,
  ditorus: /* glsl */ `
    float de(vec4 p, out float trap) {
      vec2 a = vec2(length(p.xy) - uF[0].x, p.z);
      vec2 b = vec2(length(a) - uF[0].y, p.w);
      trap = atan(p.y, p.x) / 6.2831853 + 0.5;
      return length(b) - uF[0].z;
    }`,
  gyroid: /* glsl */ `
    float de(vec4 p, out float trap) {
      vec4 q = p * uF[0].x;
      float g = dot(sin(q), cos(q.yzwx));
      trap = 0.5 + 0.5 * sin(q.x + q.z);
      float wall = (abs(g) - uF[0].y) / (uF[0].x * 2.0);
      return max(wall, length(p) - 1.0);
    }`,
};

/** The same solids in plain numbers, for the library thumbnails and the tests. */
export const FIELD_INSIDE: Record<string, (p: number[], u: number[]) => number> = {
  julia([x, y, z, w], c) {
    for (let i = 0; i < 24; i++) {
      const s = 2 * x;
      [x, y, z, w] = [x * x - y * y - z * z - w * w + c[0], s * y + c[1], s * z + c[2], s * w + c[3]];
      if (x * x + y * y + z * z + w * w > 16) return i / 24;
    }
    return 1;
  },
  juliabrot([x, y, a, b]) {
    a -= 0.45;
    for (let i = 0; i < 40; i++) {
      [x, y] = [x * x - y * y + a, 2 * x * y + b];
      if (x * x + y * y > 16) return i / 40;
    }
    return 1;
  },
  sponge(p, [levels, narrow]) {
    if (p.some((x) => Math.abs(x) > 1)) return 0;
    let q = p.map((x) => (x + 1) / 2);
    for (let i = 0; i < levels; i++) {
      q = q.map((x) => x * 3);
      if (q.filter((x) => Math.floor(x) === 1).length >= (narrow ? 3 : 2)) return 0;
      q = q.map((x) => x - Math.floor(x));
    }
    return 1;
  },
  tiger: ([x, y, z, w], [a, b, r]) => +(Math.hypot(Math.hypot(x, y) - a, Math.hypot(z, w) - b) < r),
  ditorus: ([x, y, z, w], [a, b, r]) => +(Math.hypot(Math.hypot(Math.hypot(x, y) - a, z) - b, w) < r),
  gyroid(p, [f, t]) {
    if (Math.hypot(...p) > 1) return 0;
    const g = p.reduce((s, x, i) => s + Math.sin(x * f) * Math.cos(p[(i + 1) % 4] * f), 0);
    return +(Math.abs(g) < t);
  },
};
