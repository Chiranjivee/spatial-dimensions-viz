import type { Everyday } from './everyday';

/** A finite set of flat cells in 4D: vertices, edges, 2D faces and 3D cells. */
export interface Polytope {
  verts: number[][];
  edges: [number, number][];
  /** Vertex loops, in order round the face. */
  faces: number[][];
  /** Face indices of each 3D cell. */
  cells: number[][];
  /** Orbit number of each edge, face and cell: which family of parts it belongs to. */
  edgeKind: number[];
  faceKind: number[];
  cellKind: number[];
}

/** A triangulated surface with 4D tangents, so it can be lit after projection. */
export interface SurfaceMesh {
  position: Float32Array; // 4 per vertex
  tangentU: Float32Array; // 4 per vertex
  tangentV: Float32Array; // 4 per vertex
  /** cos and sin of the hue angle, then a value that is negative where the surface is cut away. */
  tint: Float32Array; // 3 per vertex
  index: Uint32Array;
  /** Runs of the index that each lie at one depth in w, so they can be shown or hidden singly. */
  sheets?: { start: number; count: number; w: number; firstVertex: number; vertices: number; moves: boolean }[];
}

/** Straight segments in 4D, drawn as tubes. */
export interface Segments {
  /** 8 per segment: both end points. */
  ends: Float32Array;
  /** Hue in [0, 1) per segment. */
  tint: Float32Array;
}

/** A solid given by a distance estimate, drawn by ray marching its 3D slice. */
export interface Field {
  key: string;
  /** Up to eight numbers handed to the shader. */
  uniforms: number[];
  /** Radius of a ball that holds the whole object. */
  bound: number;
  /** Safety factor on each marching step. */
  step: number;
  /** The solid holds the centre, so inverting it would fill all of space. */
  coversCentre?: boolean;
}

export interface Count {
  label: string;
  value: string;
}

export interface Shape {
  name: string;
  counts: Count[];
  /** An ordinary 3D object lying in w = 0. */
  flat?: boolean;
  polytope?: Polytope;
  surface?: SurfaceMesh;
  segments?: Segments;
  /** 4 per point. */
  points?: { position: Float32Array; tint: Float32Array };
  field?: Field;
  /** A field that also has real colours and, for projections, a mesh. */
  solid?: Everyday;
  /** Multiplies edge thickness; dense objects need finer lines. */
  fineness?: number;
}

export type ParamValue = number | string;
export type Params = Record<string, ParamValue>;

export type ParamSpec =
  | { key: string; label: string; type: 'range'; min: number; max: number; step: number; value: number; hint?: string }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[]; value: string }
  | { key: string; label: string; type: 'formula'; value: string; examples?: string[] }
  | { key: string; label: string; type: 'diagram'; value: string }
  | { key: string; label: string; type: 'file'; value: string; accept: string };
