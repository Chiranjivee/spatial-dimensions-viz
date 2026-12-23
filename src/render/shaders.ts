import { STEREO_SCALE } from '../math/view4d';

/** 4D → 3D, shared by every vertex shader. The CPU copy lives in math/view4d.ts. */
const TRANSFORM = /* glsl */ `
  uniform mat4 uRot;
  uniform int uProjection;      // 0 parallel, 1 perspective, 2 stereographic
  uniform float uEye, uInvert, uInvertCentre, uShrink, uFar;

  vec4 toView4(vec4 p) {
    vec4 q = uRot * p;
    if (uInvert > 0.0) {
      vec4 d = q;
      d.w -= uInvertCentre;
      d *= (1.0 - uInvertCentre * uInvertCentre) / max(dot(d, d), 1e-4);
      d.w -= uInvertCentre;
      q = mix(q, d, uInvert);
    }
    return q;
  }
  /** xyz: the 3D point. w: how much this spot is magnified. */
  vec4 toView3(vec4 q) {
    float k = 1.0;
    if (uProjection == 1) k = uEye / max(uEye - q.w, 0.04 * uEye);
    else if (uProjection == 2) {
      q /= max(length(q), 1e-5);
      k = ${STEREO_SCALE.toFixed(3)} / max(1.0 - q.w, 1e-3);
    }
    return vec4(q.xyz * k, k);
  }
  float depthW(vec4 q) { return uProjection == 2 ? q.w / max(length(q), 1e-5) : q.w; }
  /** Magnification of tubes and balls, tapering to nothing as they run off to infinity. */
  float girth(vec4 P) { return clamp(uProjection == 2 ? P.w * 1.4 : P.w, 0.3, 5.0) * (1.0 - smoothstep(0.6 * uFar, uFar, length(P.xyz))); }
  /** Hue from the Hopf map: constant along each great circle of one family. */
  vec2 fibre(vec4 p) {
    float a = atan(p.y, p.x) - atan(p.w, p.z);
    return vec2(cos(a), sin(a));
  }
`;

const SHADE = /* glsl */ `
  uniform int uColour;          // 0 w, 1 parts, 2 fibres
  uniform vec3 uKata, uMid, uSheet, uAna;
  uniform sampler2D uPalette;
  uniform float uFar;           // beyond this radius things fade out
  uniform float uAmbient, uKey, uGloss;

  #ifndef MIDDLE
    #define MIDDLE uSheet
  #endif
  vec3 wRamp(float w) {
    float t = clamp(w, -1.0, 1.0);
    return mix(MIDDLE, t > 0.0 ? uAna : uKata, smoothstep(0.02, 0.75, abs(t)));
  }
  vec3 hueAt(vec2 cs) { return texture(uPalette, vec2(atan(cs.y, cs.x) / 6.2831853 + 0.5 / 256.0, 0.5)).rgb; }
  vec3 paint(float w, vec2 part, vec2 fib) {
    return uColour == 0 ? wRamp(w) : hueAt(uColour == 1 ? part : fib);
  }
  /** Studio light fixed to the viewer: a soft key from upper left, sky fill, a small highlight. */
  vec3 light(vec3 base, vec3 N, vec3 V, float ao) {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 L = normalize(-0.55 * right + 0.75 * up + 0.6 * back);
    float d = dot(N, L);
    float diffuse = max(0.0, 0.25 + 0.75 * d);
    float sky = 0.65 + 0.35 * N.y;
    float gloss = pow(max(0.0, dot(N, normalize(L + V))), 48.0) * uGloss;
    float rim = pow(1.0 - max(0.0, dot(N, V)), 3.0) * 0.18;
    return base * (uAmbient * sky * ao + uKey * diffuse * mix(0.5, 1.0, ao) + rim) + gloss * ao;
  }
  float nearFar(vec3 P) {
    return (1.0 - smoothstep(0.62 * uFar, uFar, length(P))) * smoothstep(0.12, 0.5, distance(P, cameraPosition));
  }
`;

export const TUBE_VERT = /* glsl */ `
  in vec4 iA, iB, iC;
  in float iTint;
  uniform float uRadius;
  ${TRANSFORM}
  out vec3 vN, vP;
  out float vW;
  out vec2 vPart, vFib;
  void main() {
    vec4 a = mix(iA, iC, uShrink), b = mix(iB, iC, uShrink);
    float t = position.x;
    vec4 body = mix(a, b, t);
    vec4 q = toView4(body);
    vec4 P = toView3(q);
    vec3 T = toView3(toView4(mix(a, b, t + 0.02))).xyz - toView3(toView4(mix(a, b, t - 0.02))).xyz;
    T = dot(T, T) > 1e-14 ? normalize(T) : vec3(0.0, 1.0, 0.0);
    vec3 side = cross(T, normalize(cameraPosition - P.xyz));
    side = dot(side, side) > 1e-6 ? normalize(side) : normalize(cross(T, vec3(0.31, 0.95, 0.07)));
    vN = side * position.y + cross(side, T) * position.z;
    vP = P.xyz + vN * uRadius * girth(P);
    vW = depthW(q);
    vPart = vec2(cos(6.2831853 * iTint), sin(6.2831853 * iTint));
    vFib = fibre(body);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }
`;

export const BALL_VERT = /* glsl */ `
  in vec4 iA;
  in float iTint;
  uniform float uRadius;
  ${TRANSFORM}
  out vec3 vN, vP;
  out float vW;
  out vec2 vPart, vFib;
  void main() {
    vec4 q = toView4(iA);
    vec4 P = toView3(q);
    vN = normalize(position);
    vP = P.xyz + vN * uRadius * girth(P);
    vW = depthW(q);
    vPart = vec2(cos(6.2831853 * iTint), sin(6.2831853 * iTint));
    vFib = fibre(iA);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }
`;

export const SOLID_FRAG = /* glsl */ `
  layout(location = 0) out vec4 outColour;
  in vec3 vN, vP;
  in float vW;
  in vec2 vPart, vFib;
  #define MIDDLE uMid
  ${SHADE}
  void main() {
    #ifdef SHADOW
      outColour = vec4(0.0, 0.0, 0.0, 1.0);
    #else
      vec3 V = normalize(cameraPosition - vP);
      outColour = vec4(light(paint(vW, vPart, vFib), normalize(vN), V, 1.0), 1.0);
    #endif
  }
`;

export const FACE_VERT = /* glsl */ `
  in vec4 aPos, aTu, aTv, aCell;
  in vec3 aTint;
  uniform vec4 uShift;
  ${TRANSFORM}
  out vec3 vN, vP;
  out float vW, vKeep;
  out vec2 vPart;
  out vec4 vBody;
  void main() {
    vec4 body = mix(aPos, aCell, uShrink) + uShift * aCell.x;
    vec4 q = toView4(body);
    vec4 P = toView3(q);
    #ifdef SLICE
      vN = vec3(0.0);
      vW = aTu.x;               // which way the cut cell faces along w
    #else
      const float e = 0.006;
      vec3 pu = toView3(toView4(body + e * aTu)).xyz - P.xyz;
      vec3 pv = toView3(toView4(body + e * aTv)).xyz - P.xyz;
      vN = cross(pu, pv) / (e * e * P.w * P.w);
      vW = depthW(q);
    #endif
    vP = P.xyz;
    vKeep = aTint.z;
    vPart = aTint.xy;
    vBody = body;
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }
`;

/** `skin` is GLSL giving an object its own colours, or empty. */
export const faceFrag = (skin: string) => /* glsl */ `
  layout(location = 0) out vec4 outColour;
  #ifdef GLASS
    layout(location = 1) out vec4 outWeight;
    uniform highp sampler2D tDepth;
    uniform sampler2D tSolid;
  #endif
  in vec3 vN, vP;
  in float vW, vKeep;
  in vec2 vPart;
  in vec4 vBody;
  uniform float uOpacity;
  ${SHADE}
  ${skin && `uniform float uScale;
${skin}`}
  vec2 fib(vec4 p) { float a = atan(p.y, p.x) - atan(p.w, p.z); return vec2(cos(a), sin(a)); }
  void main() {
    if (vKeep < 0.0) discard;
    float fade = nearFar(vP);
    if (fade < 0.01) discard;
    #ifdef GLASS
      ivec2 at = ivec2(gl_FragCoord.xy);
      float wall = texelFetch(tDepth, at, 0).r;
      // On the soft rim of a tube, part of the pixel still sees past it.
      if (texelFetch(tSolid, at, 0).a < 0.99) wall = 1.0;
      if (gl_FragCoord.z > wall) discard;
    #endif
    vec3 V = normalize(cameraPosition - vP);
    vec3 N = vN;
    if (!(dot(N, N) > 1e-6)) N = cross(dFdx(vP), dFdy(vP));
    N = normalize(N);
    if (dot(N, V) < 0.0) N = -N;
    // A sheet looks denser edge-on, as tinted acrylic does.
    float a = 1.0 - pow(1.0 - min(uOpacity, 0.995), 1.0 / max(dot(N, V), 0.16));
    #ifdef SHADOW
      outColour = vec4(vec3(0.0), uOpacity * fade);
    #else
      vec3 base = ${skin ? 'uColour == 1 ? skin(vBody / uScale) : ' : ''}paint(vW, vPart, fib(vBody));
      #ifdef FILMS
        // Flat 3D things: films keep their own tint, and whatever leaves our space takes the colour of its direction.
        if (vPart.x < 0.5) base = filmColour(int(vPart.y + 0.5));
        else a = max(a, 0.82);
        base = mix(base, vBody.w > 0.0 ? uAna : uKata, 0.8 * smoothstep(0.05, 0.3, abs(vBody.w)));
      #endif
      vec3 c = light(base, N, V, 1.0);
      #ifdef GLASS
        a *= fade;
        // Order-independent blending: nearer sheets weigh more in the average.
        float w = a * clamp(exp(-2.4 * (distance(vP, cameraPosition) - length(cameraPosition))), 0.02, 60.0);
        outColour = vec4(c * w, a);
        outWeight = vec4(w, 0.0, 0.0, a);
      #else
        outColour = vec4(c * fade, fade);
      #endif
    #endif
  }
`;

export const SCREEN_VERT = /* glsl */ `
  out vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Marches rays through the slice w = uSlice of a 4D solid. `skinned`: `de` also defines skin(). */
export const fieldFrag = (de: string, skinned: boolean) => /* glsl */ `
  layout(location = 0) out vec4 outColour;
  in vec2 vUv;
  uniform mat4 uRot, uUnproject, uClip;
  // uMag: how much a perspective projection enlarges things at this depth in w.
  uniform float uInvert, uInvertCentre, uSlice, uBound, uStep, uScale, uMag, uFilm;
  uniform vec4 uF[2];
  ${SHADE}
  ${de}
  float spread;                 // how much the inversion stretches space here
  vec4 pull(vec4 q) {
    spread = 1.0;
    if (uInvert > 0.0) {
      // Rays run backwards, from the picture to the object, so undo the inversion.
      vec4 d = q;
      d.w += uInvertCentre;
      float k = (1.0 - uInvertCentre * uInvertCentre) / max(dot(d, d), 1e-3);
      spread = 1.0 - uInvert + uInvert * k;
      d *= k;
      d.w += uInvertCentre;
      q = mix(q, d, uInvert);
    }
    return transpose(uRot) * q / uScale;
  }
  float map(vec4 q, out float trap) {
    vec4 p = pull(vec4(q.xyz / uMag, q.w));
    float s = spread;
    return de(p, trap) * uScale * uMag / s;
  }
  float map3(vec3 p) { float t; return map(vec4(p, uSlice), t); }
  #ifdef FILMS
    void filmsAt(vec3 p, out float f[FILMS]) {
      vec4 q = pull(vec4(p / uMag, uSlice));
      float s = uScale * uMag / spread;
      films(q, f);
      for (int j = 0; j < FILMS; j++) f[j] *= s;
    }
    vec3 filmNormal(vec3 p, int j) {
      vec2 e = vec2(1.0, -1.0) * 0.002;
      float a[FILMS], b[FILMS], c[FILMS], d[FILMS];
      filmsAt(p + e.xyy, a); filmsAt(p + e.yyx, b); filmsAt(p + e.yxy, c); filmsAt(p + e.xxx, d);
      return normalize(e.xyy * a[j] + e.yyx * b[j] + e.yxy * c[j] + e.xxx * d[j] + 1e-9);
    }
  #endif
  void main() {
    vec4 n4 = uUnproject * vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
    vec4 f4 = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 o = n4.xyz / n4.w;
    vec3 dir = f4.xyz / f4.w - o;
    dir = normalize(dir);
    float b = dot(o, dir), h = b * b - dot(o, o) + uBound * uBound * uMag * uMag;
    if (h < 0.0) discard;
    h = sqrt(h);
    float t = max(0.0, -b - h), end = -b + h;
    if (end < 0.0) discard;
    float trap = 0.0, eps = 1e-3;
    bool hit = false;
    #ifdef SHADOW
      const int STEPS = 60;
    #else
      const int STEPS = 220;
    #endif
    // What the see-through skins in front add up to, and how much still shows through them.
    vec3 veil = vec3(0.0);
    float clear = 1.0;
    #ifdef FILMS
      float f[FILMS], was[FILMS], stride = 0.0;
      filmsAt(o + dir * t, was);
    #endif
    for (int i = 0; i < STEPS; i++) {
      vec3 p = o + dir * t;
      float d = map(vec4(p, uSlice), trap);
      eps = 0.00045 * (1.0 + t);
      #ifdef FILMS
        filmsAt(p, f);
        for (int j = 0; j < FILMS; j++) {
          if (f[j] * was[j] < 0.0) {
            #ifdef SHADOW
              clear *= 0.8;
            #else
              // Light it where it was crossed, not where this step happened to land.
              vec3 n = filmNormal(p - dir * stride * f[j] / (f[j] - was[j]), j);
              if (dot(n, dir) > 0.0) n = -n;
              float a = 1.0 - pow(1.0 - min(uFilm, 0.98), 1.0 / max(-dot(n, dir), 0.14));
              veil += clear * a * light(filmColour(j), n, -dir, 1.0);
              clear *= 1.0 - a;
            #endif
          }
          was[j] = f[j];
        }
      #endif
      if (d < eps) { hit = true; break; }
      #ifdef FILMS
        for (int j = 0; j < FILMS; j++) d = min(d, max(abs(f[j]), 0.004));
        stride = d * uStep;
      #endif
      t += d * uStep;
      if (t > end) break;
    }
    if (!hit) {
      if (clear > 0.995) discard;
      #ifdef SHADOW
        outColour = vec4(0.0, 0.0, 0.0, 1.0 - clear);
      #else
        outColour = vec4(veil, 1.0 - clear);
        gl_FragDepth = 1.0;
      #endif
      return;
    }
    #ifdef SHADOW
      outColour = vec4(0.0, 0.0, 0.0, 1.0);
    #else
      vec3 p = o + dir * t;
      vec2 e = vec2(1.0, -1.0) * max(eps * 1.5, 0.0008);
      vec3 N = normalize(e.xyy * map3(p + e.xyy) + e.yyx * map3(p + e.yyx) + e.yxy * map3(p + e.yxy) + e.xxx * map3(p + e.xxx));
      if (!(dot(N, N) > 0.5)) N = -dir;
      // How far the solid's 4D surface leans towards ana or kata here.
      float u1, u2, g = 0.004;
      float dw = (map(vec4(p, uSlice + g), u1) - map(vec4(p, uSlice - g), u2)) / uMag;
      float d3 = length(vec3(map3(p + vec3(g, 0, 0)) - map3(p - vec3(g, 0, 0)), map3(p + vec3(0, g, 0)) - map3(p - vec3(0, g, 0)), map3(p + vec3(0, 0, g)) - map3(p - vec3(0, 0, g))));
      float lean = dw / max(length(vec2(dw, d3)), 1e-6);
      float ao = 0.0, k = 1.0;
      for (int i = 1; i <= 5; i++) {
        float r = 0.028 * float(i) * float(i);
        ao += k * max(0.0, r - map3(p + N * r));
        k *= 0.62;
      }
      ao = clamp(1.0 - 2.4 * ao, 0.0, 1.0);
      float turn = 6.2831853 * trap;
      vec3 base = paint(lean, vec2(cos(turn), sin(turn)), vec2(cos(turn), sin(turn)));
      ${skinned ? 'if (uColour == 1) base = skin(pull(vec4(p / uMag, uSlice)));' : ''}
      outColour = vec4(veil + clear * light(base, N, -dir, ao), 1.0);
      vec4 clip = uClip * vec4(p, 1.0);
      gl_FragDepth = 0.5 + 0.5 * clip.z / clip.w;
    #endif
  }
`;

export const BLUR_FRAG = /* glsl */ `
  layout(location = 0) out vec4 outColour;
  in vec2 vUv;
  uniform sampler2D tSource;
  uniform vec2 uDir;
  void main() {
    vec4 s = vec4(0.0);
    float n = 0.0;
    for (int i = -8; i <= 8; i++) {
      float w = exp(-float(i * i) / 26.0);
      s += texture(tSource, vUv + uDir * float(i)) * w;
      n += w;
    }
    outColour = s / n;
  }
`;

/** Ground, floor shadow, solid parts, then the glass sheets over them. */
export const COMPOSITE_FRAG = /* glsl */ `
  layout(location = 0) out vec4 outColour;
  in vec2 vUv;
  uniform sampler2D tSolid, tGlass, tWeight, tShadow;
  uniform bool uGlass, uFloor;
  uniform vec3 uGround, uPool, uEyePos;
  uniform float uFloorY, uFloorSize, uShadowDepth;
  uniform mat4 uUnproject;
  vec3 encode(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
  void main() {
    vec3 c = uGround;
    if (uFloor) {
      vec4 f = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec3 d = normalize(f.xyz / f.w - uEyePos);
      float t = (uFloorY - uEyePos.y) / d.y;
      if (t > 0.0 && d.y < -0.01) {
        vec3 p = uEyePos + d * t;
        float r = length(p.xz) / uFloorSize;
        float fall = smoothstep(1.0, 0.1, r) * smoothstep(0.01, 0.18, -d.y);
        c = mix(c, uPool, fall);
        vec2 uv = vec2(p.x, -p.z) / uFloorSize * 0.5 + 0.5;
        if (r < 1.0) c *= 1.0 - uShadowDepth * texture(tShadow, uv).a * fall;
      }
    }
    vec4 s = texture(tSolid, vUv);
    c = c * (1.0 - s.a) + s.rgb;
    if (uGlass) {
      vec4 g = texture(tGlass, vUv);
      float w = texture(tWeight, vUv).r;
      c = mix(g.rgb / max(w, 1e-5), c, g.a);
    }
    // A touch of noise hides banding in the soft gradients.
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    outColour = vec4(encode(c) + (n - 0.5) / 255.0, 1.0);
  }
`;
