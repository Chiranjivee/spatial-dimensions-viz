import * as THREE from 'three';
import { identity } from '../math/mat4d';
import type { Projection, View4 } from '../math/view4d';
import { FIELD_GLSL } from '../shapes/fields';
import { THIN } from '../shapes/everyday';
import type { Shape, SurfaceMesh } from '../shapes/types';
import { ballGeometry, faceGeometry, polytopeEdges, surfaceGeometry, tubeGeometry } from './geometry';
import { THEMES, wheelTexture, type ThemeName } from './palette';
import { BALL_VERT, BLUR_FRAG, COMPOSITE_FRAG, faceFrag, FACE_VERT, fieldFrag, SCREEN_VERT, SOLID_FRAG, TUBE_VERT } from './shaders';
import { Slicer } from './slicer';

export interface Scene4 extends View4 {
  view: 'shadow' | 'slice' | 'both';
  slice: number;
  edges: boolean;
  corners: boolean;
  faces: boolean;
  thickness: number;
  opacity: number;
  shrink: number;
  colour: 'w' | 'part' | 'fibre';
  floor: boolean;
  theme: ThemeName;
}

type Uniforms = Record<string, THREE.IUniform>;
const PROJECTION: Record<Projection, number> = { parallel: 0, perspective: 1, stereographic: 2 };
const COLOUR = { w: 0, part: 1, fibre: 2 };
const FLOOR_Y = -1.32;
const FLOOR_SIZE = 3.4;
const EDGE = 0.0125;
/** Given to sheets that should not be drawn just now. */
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });

/** Meshes for one way of cutting the shape up: whole, or cell by cell. */
interface Parts {
  straight?: THREE.BufferGeometry;
  curved?: THREE.BufferGeometry;
  faces?: THREE.BufferGeometry;
}

export class Engine {
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  private gl: THREE.WebGLRenderer;
  private solid!: THREE.WebGLRenderTarget;
  private glass!: THREE.WebGLRenderTarget;
  private shadow: THREE.WebGLRenderTarget[];
  private shadowCamera = new THREE.OrthographicCamera(-FLOOR_SIZE, FLOOR_SIZE, FLOOR_SIZE, -FLOOR_SIZE, 0.1, 12);

  private world = new THREE.Scene();
  private sheets = new THREE.Scene();
  private screen = new THREE.Scene();
  private quad: THREE.Mesh;
  private common: Uniforms;
  private own: Uniforms;
  private flat: Uniforms;

  private tubes: THREE.Mesh;
  private balls: THREE.Mesh;
  private faces: THREE.Mesh;
  private cutFaces: THREE.Mesh;
  private cutEdges: THREE.Mesh;
  private cutPoints: THREE.Mesh;
  private field: THREE.Mesh | null = null;
  private fieldCode = '';
  private faceCode = '';

  private solidFace: THREE.ShaderMaterial;
  private glassFace: THREE.ShaderMaterial;
  private composite: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private palettes: Record<ThemeName, THREE.Texture>;

  private shape: Shape | null = null;
  private whole: Parts = {};
  private apart: Parts = {};
  private slicer: Slicer | null = null;
  private width = 1;
  private height = 1;
  private heavy = false;
  private frames = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.gl.autoClear = false;
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace; // the composite pass encodes
    this.palettes = { light: wheelTexture('light'), dark: wheelTexture('dark') };

    const u = (value: unknown): THREE.IUniform => ({ value });
    this.common = {
      uColour: u(0), uKata: u(new THREE.Color()), uMid: u(new THREE.Color()), uSheet: u(new THREE.Color()), uAna: u(new THREE.Color()), uPalette: u(null),
      uFar: u(6), uAmbient: u(1), uKey: u(1), uGloss: u(0),
    };
    this.own = {
      ...this.common, uRot: u(new THREE.Matrix4()), uProjection: u(1), uEye: u(2), uInvert: u(0), uInvertCentre: u(0), uShrink: u(0),
      uRadius: u(0.01), uOpacity: u(0.2), uShift: u(new THREE.Vector4()),
    };
    // Slices arrive already rotated and inverted, so theirs stay neutral.
    this.flat = { ...this.own, uRot: u(new THREE.Matrix4()), uInvert: u(0), uShrink: u(0), uProjection: u(0), uOpacity: u(1), uRadius: u(0.01) };

    const material = (vertexShader: string, fragmentShader: string, uniforms: Uniforms, o: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide, ...o });
    const asShadow: THREE.ShaderMaterialParameters = {
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    };
    const mesh = (vert: string, frag: string, uniforms: Uniforms, defines: Record<string, unknown> = {}, scene = this.world) => {
      const lit = material(vert, frag, uniforms, { defines: { ...defines } });
      const m = new THREE.Mesh(new THREE.BufferGeometry(), lit);
      m.frustumCulled = false;
      m.visible = false;
      m.userData = { lit, shadow: material(vert, frag, uniforms, { ...asShadow, defines: { ...defines, SHADOW: 1 } }) };
      scene.add(m);
      return m;
    };
    this.tubes = mesh(TUBE_VERT, SOLID_FRAG, this.own);
    this.balls = mesh(BALL_VERT, SOLID_FRAG, { ...this.own, uRadius: u(0.02) });
    this.faces = mesh(FACE_VERT, faceFrag(''), this.own);
    this.solidFace = this.faces.userData.lit;
    this.cutFaces = mesh(FACE_VERT, faceFrag(''), this.flat, { SLICE: 1 });
    this.cutEdges = mesh(TUBE_VERT, SOLID_FRAG, this.flat);
    this.cutPoints = mesh(BALL_VERT, SOLID_FRAG, { ...this.flat, uRadius: u(0.02) });

    this.glassFace = material(FACE_VERT, faceFrag(''), { ...this.own, tDepth: u(null), tSolid: u(null) }, {
      defines: { GLASS: 1 }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });

    const small = { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.shadow = [new THREE.WebGLRenderTarget(384, 384, small), new THREE.WebGLRenderTarget(384, 384, small)];
    this.shadowCamera.position.set(0, 6, 0);
    this.shadowCamera.up.set(0, 0, -1);
    this.shadowCamera.lookAt(0, 0, 0);

    this.composite = material(SCREEN_VERT, COMPOSITE_FRAG, {
      tSolid: u(null), tGlass: u(null), tWeight: u(null), tShadow: u(this.shadow[0].texture), uGlass: u(false), uFloor: u(true),
      uGround: u(new THREE.Color()), uPool: u(new THREE.Color()), uEyePos: u(new THREE.Vector3()), uFloorY: u(FLOOR_Y),
      uFloorSize: u(FLOOR_SIZE), uShadowDepth: u(0.4), uUnproject: u(new THREE.Matrix4()),
    }, { depthTest: false, depthWrite: false });
    this.blur = material(SCREEN_VERT, BLUR_FRAG, { tSource: u(null), uDir: u(new THREE.Vector2()) }, { depthTest: false, depthWrite: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.composite);
    this.quad.frustumCulled = false;
    this.screen.add(this.quad);
    this.setSize(1, 1, 1, 1);
  }

  /** `scale` renders the 3D part at a fraction of the canvas and stretches it. */
  setSize(cssWidth: number, cssHeight: number, dpr: number, scale: number) {
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(cssWidth, cssHeight, false);
    const w = Math.max(1, Math.round(cssWidth * dpr * scale));
    const h = Math.max(1, Math.round(cssHeight * dpr * scale));
    this.camera.aspect = cssWidth / cssHeight;
    this.camera.updateProjectionMatrix();
    if (this.solid && w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.solid?.depthTexture?.dispose();
    this.solid?.dispose();
    this.glass?.dispose();
    const samples = Math.min(4, this.gl.capabilities.maxSamples);
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.solid = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthTexture });
    this.glass = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, count: 2, depthBuffer: false });
    this.glassFace.uniforms.tDepth.value = depthTexture;
    this.glassFace.uniforms.tSolid.value = this.solid.texture;
    this.composite.uniforms.tSolid.value = this.solid.texture;
    this.composite.uniforms.tGlass.value = this.glass.textures[0];
    this.composite.uniforms.tWeight.value = this.glass.textures[1];
  }

  setShape(shape: Shape) {
    // When only an object's moving part has moved, uShift says where to, and its meshes still stand.
    const same = !!shape.solid?.shift && shape.solid.glsl === this.shape?.solid?.glsl;
    if (!same) {
      for (const parts of [this.whole, this.apart]) for (const g of Object.values(parts)) g?.dispose();
      this.whole = {};
      this.apart = {};
    }
    this.slicer = null;
    this.shape = shape;
    const code = shape.solid?.glsl ?? (shape.field ? FIELD_GLSL[shape.field.key] : '');
    // Compiling a marching shader is slow, so moving a slider only swaps the numbers.
    if (this.field && code !== this.fieldCode) {
      this.world.remove(this.field);
      (this.field.userData.lit as THREE.Material).dispose();
      (this.field.userData.shadow as THREE.Material).dispose();
      this.field = null;
    }
    this.fieldCode = code;
    if (shape.field) {
      this.field ??= this.makeField(code, !!shape.solid);
      this.fillField(shape);
    }
    this.wearSkin(shape);

    this.balls.geometry.dispose();
    this.balls.geometry = new THREE.BufferGeometry();
    const p = shape.polytope;
    if (p) {
      const pos = new Float32Array(p.verts.flat());
      const tint = new Float32Array(p.verts.length);
      this.balls.geometry = ballGeometry(pos, tint);
    }
    this.heavy = (p?.edges.length ?? shape.segments?.tint.length ?? 0) > 9000 || (shape.surface?.index.length ?? 0) > 400000;
  }

  /** Give the glass and solid faces the object's own colours, or take them away again. */
  private wearSkin(shape: Shape) {
    const code = shape.solid?.glsl ?? '';
    for (const m of [this.solidFace, this.glassFace]) {
      if (shape.solid) {
        m.uniforms.uS = { value: shape.solid.numbers };
        m.uniforms.uScale = { value: fieldScale(shape) };
      }
      if (code !== this.faceCode) {
        m.fragmentShader = faceFrag(code);
        m.needsUpdate = true;
      }
    }
    this.faceCode = code;
  }

  private fillField(shape: Shape) {
    const f = shape.field!;
    const u = (this.field!.userData.lit as THREE.ShaderMaterial).uniforms;
    (u.uF.value as THREE.Vector4[]).forEach((v, i) => v.fromArray([...f.uniforms, 0, 0, 0, 0, 0, 0, 0, 0], i * 4));
    u.uStep.value = f.step;
    u.uScale.value = fieldScale(shape);
    if (shape.solid) u.uS.value = shape.solid.numbers;
  }

  private makeField(code: string, skinned: boolean) {
    const uniforms: Uniforms = {
      ...this.own, uF: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uS: { value: null }, uSlice: { value: 0 }, uBound: { value: 1.3 },
      uStep: { value: 1 }, uScale: { value: 1 }, uMag: { value: 1 }, uFilm: { value: 0.3 }, uUnproject: { value: new THREE.Matrix4() }, uClip: { value: new THREE.Matrix4() },
    };
    const make = (defines: Record<string, unknown>) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: SCREEN_VERT, fragmentShader: fieldFrag(code, skinned), uniforms, defines,
        depthFunc: THREE.AlwaysDepth, depthWrite: true,
      });
    const lit = make({});
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lit);
    m.frustumCulled = false;
    m.userData = { lit, shadow: make({ SHADOW: 1 }) };
    this.world.add(m);
    return m;
  }

  private segments(perCell: boolean) {
    const s = this.shape!;
    if (s.polytope) return polytopeEdges(s.polytope, perCell);
    return s.segments ? { ...s.segments, centres: null } : null;
  }

  private tubesFor(parts: Parts, perCell: boolean, curved: boolean) {
    const slot = curved && this.shape!.polytope ? 'curved' : 'straight';
    if (!parts[slot]) {
      const seg = this.segments(perCell);
      if (!seg) return null;
      const n = seg.tint.length;
      // Vertex work is what limits integrated graphics, so dense objects get simpler tubes.
      const round = n < 800 ? 10 : n < 2500 ? 7 : n < 9000 ? 5 : n < 20000 ? 4 : 3;
      const along = slot === 'curved' ? Math.max(2, Math.min(14, Math.floor(60000 / (n * round)))) : 1;
      parts[slot] = tubeGeometry(seg.ends, seg.tint, seg.centres, along, round);
    }
    return parts[slot]!;
  }

  private facesFor(parts: Parts, perCell: boolean) {
    const s = this.shape!;
    if (!parts.faces) {
      if (s.polytope?.faces.length) parts.faces = faceGeometry(s.polytope, perCell);
      else if (s.surface) parts.faces = surfaceGeometry(s.surface);
      else if (s.solid) {
        const mesh = s.solid.shells(fieldScale(s));
        parts.faces = surfaceGeometry(mesh);
        if (s.solid.seeThrough) {
          for (const { start, count } of mesh.sheets!) parts.faces.addGroup(start, count, 0);
          parts.faces.userData.sheets = mesh.sheets;
        }
      }
    }
    return parts.faces ?? null;
  }

  private apply(s: Scene4) {
    const t = THEMES[s.theme];
    const c = this.common;
    (c.uKata.value as THREE.Color).set(t.kata);
    (c.uMid.value as THREE.Color).set(t.mid);
    (c.uSheet.value as THREE.Color).set(t.sheet);
    (c.uAna.value as THREE.Color).set(t.ana);
    c.uPalette.value = this.palettes[s.theme];
    c.uAmbient.value = t.ambient;
    c.uKey.value = t.key;
    c.uGloss.value = t.gloss;
    c.uColour.value = COLOUR[s.colour];
    c.uFar.value = s.projection === 'stereographic' ? 1.32 : 6;

    const o = this.own;
    const m = s.rot;
    (o.uRot.value as THREE.Matrix4).set(
      m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], m[12], m[13], m[14], m[15],
    );
    o.uProjection.value = PROJECTION[s.projection];
    o.uEye.value = s.eye;
    o.uInvert.value = s.invert;
    o.uInvertCentre.value = s.invertCentre;
    const fine = (this.shape?.fineness ?? 1) * s.thickness;
    const ghost = s.view === 'both' ? 0.6 : 1;
    o.uRadius.value = EDGE * fine * ghost;
    o.uOpacity.value = s.opacity * (s.view === 'both' ? 0.6 : 1);
    this.balls.material && ((this.balls.userData.lit as THREE.ShaderMaterial).uniforms.uRadius.value = EDGE * 2.5 * fine * ghost);

    this.composite.uniforms.uGround.value.set(t.ground);
    this.composite.uniforms.uPool.value.set(t.pool);
    this.composite.uniforms.uShadowDepth.value = t.shadow;
    this.composite.uniforms.uFloor.value = s.floor;

    const cuts = this.flat;
    // In the combined view the slice must land where its cells do in the projection.
    cuts.uProjection.value = s.view === 'both' ? PROJECTION[s.projection] : 0;
    // A sliced surface is only a curve, so draw it boldly.
    cuts.uRadius.value = EDGE * s.thickness * (this.shape?.surface ? 1.5 : 0.8 * Math.max(0.35, this.shape?.fineness ?? 1));
    (this.cutPoints.userData.lit as THREE.ShaderMaterial).uniforms.uProjection = cuts.uProjection;
  }

  private place(s: Scene4) {
    const shape = this.shape!;
    const showWhole = (!shape.field || !!shape.solid) && s.view !== 'slice';
    const curved = s.projection === 'stereographic' || s.invert > 0;
    const split = s.shrink > 0.001 && !!shape.polytope?.cells.length;
    this.own.uShrink.value = split ? s.shrink : 0;
    const parts = split ? this.apart : this.whole;

    const line = showWhole && s.edges ? this.tubesFor(parts, split, curved) : null;
    this.tubes.visible = !!line;
    if (line) this.tubes.geometry = line;
    this.balls.visible = showWhole && s.corners && !split && !!shape.polytope;

    const sheet = showWhole && s.faces ? this.facesFor(parts, split) : null;
    this.faces.visible = !!sheet;
    if (sheet) this.faces.geometry = sheet;
    const opaque = s.opacity > 0.985 && s.view !== 'both';
    const home = opaque ? this.world : this.sheets;
    this.faces.userData.lit = opaque ? this.solidFace : this.glassFace;
    this.faces.material = this.faces.userData.lit;
    const scale = shape.solid ? fieldScale(shape) : 1;
    const shift = (this.own.uShift.value as THREE.Vector4).fromArray(shape.solid?.shift ?? [0, 0, 0, 0]).multiplyScalar(scale);
    const depths = (sheet?.userData.sheets as SurfaceMesh['sheets'])?.map((k) => k.w + (k.moves ? shift.w : 0));
    if (depths) {
      // A flat thing lying in our space is already drawn by the slice, so leave its sheet out.
      const level = s.view === 'both' && Math.abs(s.rot[15]) > 0.9999;
      const half = 2 * THIN * scale;
      sheet!.groups.forEach((g, i) => (g.materialIndex = level && Math.abs(depths[i] * s.rot[15] - s.slice) < half ? 1 : 0));
      this.faces.material = [this.faces.userData.lit, HIDDEN];
    }
    if (this.faces.parent !== home) home.add(this.faces);

    const slicing = !shape.field && s.view !== 'shadow';
    this.cutFaces.visible = this.cutEdges.visible = this.cutPoints.visible = false;
    if (slicing) this.placeSlice(s);
    if (this.field) {
      const u = (this.field.userData.lit as THREE.ShaderMaterial).uniforms;
      u.uSlice.value = s.slice;
      u.uMag.value = s.view === 'both' && s.projection === 'perspective' ? s.eye / Math.max(s.eye - s.slice, 0.04 * s.eye) : 1;
      u.uFilm.value = s.opacity;
      this.field.visible = !shape.solid || s.view !== 'shadow';
      u.uBound.value = 1.3 * (1 + 1.2 * s.invert);
    }
  }

  private placeSlice(s: Scene4) {
    this.slicer ??= new Slicer(this.shape!);
    const c = this.slicer;
    c.compute(s, s.slice);
    if (c.triangles.length) {
      const n = c.triangles.length / 4;
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(c.triangles.data.slice(0, n * 4), 4);
      const lean = new Float32Array(n * 4);
      const tint = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        lean[i * 4] = c.lean.data[i];
        const a = 2 * Math.PI * c.triangleHue.data[i];
        tint[i * 3] = Math.cos(a);
        tint[i * 3 + 1] = Math.sin(a);
        tint[i * 3 + 2] = 1;
      }
      const blank = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
      g.setAttribute('position', pos);
      g.setAttribute('aPos', pos);
      g.setAttribute('aTu', new THREE.BufferAttribute(lean, 4));
      g.setAttribute('aTv', blank);
      g.setAttribute('aCell', blank);
      g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
      this.swap(this.cutFaces, g);
    }
    if (c.segments.length && s.edges) {
      this.swap(this.cutEdges, tubeGeometry(c.segments.data.slice(0, c.segments.length), c.segmentHue.data.slice(0, c.segmentHue.length), null, 1, 6));
    }
    if (c.points.length) this.swap(this.cutPoints, ballGeometry(c.points.data.slice(0, c.points.length), c.pointHue.data.slice(0, c.pointHue.length)));
  }

  private swap(m: THREE.Mesh, g: THREE.BufferGeometry) {
    m.geometry.dispose();
    m.geometry = g;
    m.visible = true;
  }

  /** The current slice, for export. */
  get lastSlice() {
    return this.slicer;
  }

  /** `still` asks for a finished frame: nothing is moving any more. */
  render(s: Scene4, still = false) {
    if (!this.shape) return;
    const { gl, camera } = this;
    this.apply(s);
    this.place(s);
    camera.updateMatrixWorld();

    // The floor shadow is soft, so nobody sees it lag a frame or two.
    const every = this.heavy || this.field ? 4 : 2;
    if (s.floor && (still || this.frames++ % every === 0)) this.renderShadow();
    if (this.field) this.aim(this.field, camera);

    gl.setRenderTarget(this.solid);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    gl.render(this.world, camera);

    const glass = this.faces.visible && this.faces.parent === this.sheets;
    this.composite.uniforms.uGlass.value = glass;
    if (glass) {
      gl.setRenderTarget(this.glass);
      gl.setClearColor(0x000000, 1);
      gl.clear();
      gl.render(this.sheets, camera);
    }

    gl.setRenderTarget(null);
    this.quad.material = this.composite;
    this.composite.uniforms.uEyePos.value.copy(camera.position);
    this.composite.uniforms.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    gl.render(this.screen, camera);
  }

  /** Milliseconds one frame really takes, waiting for the graphics card to finish. */
  measure(s: Scene4): number {
    const g = this.gl.getContext();
    const px = new Uint8Array(4);
    g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    const t = performance.now();
    this.render(s);
    g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    return performance.now() - t;
  }

  private aim(field: THREE.Mesh, camera: THREE.Camera) {
    const u = (field.material as THREE.ShaderMaterial).uniforms;
    u.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }

  /** The 3D projection's own shadow: one more dimension down, onto the floor. */
  private renderShadow() {
    const { gl } = this;
    const all = [this.tubes, this.balls, this.faces, this.cutFaces, this.cutEdges, this.cutPoints, ...(this.field ? [this.field] : [])];
    const hidden = all.filter((m) => !m.visible);
    const worn = all.map((m) => m.material);
    for (const m of all) m.material = m.userData.shadow;
    this.balls.visible = false;
    if (this.heavy) this.faces.visible = false;
    this.shadowCamera.updateMatrixWorld();
    if (this.field) this.aim(this.field, this.shadowCamera);
    gl.setRenderTarget(this.shadow[0]);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    gl.render(this.world, this.shadowCamera);
    gl.render(this.sheets, this.shadowCamera);
    all.forEach((m, i) => (m.material = worn[i]));
    if (!hidden.includes(this.balls)) this.balls.visible = true;
    if (!hidden.includes(this.faces)) this.faces.visible = true;

    this.quad.material = this.blur;
    for (const [from, to, dx, dy] of [[0, 1, 1 / 384, 0], [1, 0, 0, 1 / 384]]) {
      this.blur.uniforms.tSource.value = this.shadow[from].texture;
      this.blur.uniforms.uDir.value.set(dx, dy);
      gl.setRenderTarget(this.shadow[to]);
      gl.clear();
      gl.render(this.screen, this.shadowCamera);
    }
  }
}

/** Marched solids are scaled so that their bounding ball just fills the stage. */
export const fieldScale = (s: Shape) => 1.3 / s.field!.bound;

export const neutralView = (): Scene4 => ({
  rot: identity(), projection: 'perspective', eye: 2, invert: 0, invertCentre: 0.3, view: 'shadow', slice: 0, edges: true, corners: false,
  faces: true, thickness: 1, opacity: 0.2, shrink: 0, colour: 'w', floor: true, theme: 'light',
});
