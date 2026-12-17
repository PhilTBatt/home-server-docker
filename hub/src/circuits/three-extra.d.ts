declare module "three" {
  export const NormalBlending: 1;
  export const AdditiveBlending: 2;
  export const SRGBColorSpace: "srgb";

  export interface Color {
    r: number;
    g: number;
    b: number;
    set(value: ColorLike): this;
    copy(other: Color): this;
    multiplyScalar(by: number): this;
    lerp(other: Color, alpha: number): this;
    clone(): Color;
  }

  export interface Vector3 {
    normalize(): this;
  }

  export class Quaternion {
    copy(other: Quaternion): this;
    setFromUnitVectors(from: Vector3, to: Vector3): this;
    setFromAxisAngle(axis: Vector3, angle: number): this;
    identity(): this;
  }

  export class Matrix4 {
    elements: number[];
  }

  export interface Object3D {
    quaternion: Quaternion;
    scale: Vector3;
    matrix: Matrix4;
    visible: boolean;
    renderOrder: number;
    frustumCulled: boolean;
    updateMatrix(): void;
  }

  export interface PerspectiveCamera {
    fov: number;
    near: number;
    far: number;
  }

  export class HemisphereLight extends Light {
    constructor(sky?: ColorLike, ground?: ColorLike, intensity?: number);
  }

  export interface BufferAttribute {
    needsUpdate: boolean;
    setXYZ(index: number, x: number, y: number, z: number): this;
  }

  export interface BufferGeometry {
    setIndex(index: number[]): this;
    rotateX(angle: number): this;
    computeVertexNormals(): void;
  }

  export class CylinderGeometry extends BufferGeometry {
    constructor(radiusTop?: number, radiusBottom?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean, thetaStart?: number, thetaLength?: number);
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(width?: number, height?: number);
  }
  export class LatheGeometry extends BufferGeometry {
    constructor(points?: Vector2[], segments?: number);
  }

  export class Texture {
    needsUpdate: boolean;
    colorSpace: string;
    anisotropy: number;
    dispose(): void;
  }
  export class CanvasTexture extends Texture {
    constructor(canvas: HTMLCanvasElement);
  }

  export interface Material {
    polygonOffset: boolean;
    polygonOffsetFactor: number;
    polygonOffsetUnits: number;
    blending: number;
    depthWrite: boolean;
    depthTest: boolean;
    vertexColors: boolean;
    needsUpdate: boolean;
  }
  export interface MeshBasicMaterial {
    map: Texture | null;
  }
  export interface MeshLambertMaterial {
    map: Texture | null;
  }
  export type ShinyOptions = { color?: ColorLike; specular?: ColorLike; shininess?: number; emissive?: ColorLike; emissiveIntensity?: number; map?: Texture | null; vertexColors?: boolean; transparent?: boolean; opacity?: number; side?: Side; depthWrite?: boolean };
  export class MeshPhongMaterial extends Material {
    constructor(options?: ShinyOptions);
    color: Color;
    emissive: Color;
    specular: Color;
    emissiveIntensity: number;
    shininess: number;
    map: Texture | null;
  }
  export type SpriteOptions = { map?: Texture | null; color?: ColorLike; transparent?: boolean; opacity?: number; blending?: number; depthWrite?: boolean; depthTest?: boolean };
  export class SpriteMaterial extends Material {
    constructor(options?: SpriteOptions);
    color: Color;
    map: Texture | null;
  }
  export class Sprite extends Object3D {
    constructor(material?: SpriteMaterial);
    material: SpriteMaterial;
  }

  export class InstancedMesh extends Mesh {
    constructor(geometry: BufferGeometry, material: Material, count: number);
    count: number;
    instanceMatrix: BufferAttribute;
    instanceColor: BufferAttribute | null;
    setMatrixAt(index: number, matrix: Matrix4): void;
    setColorAt(index: number, color: Color): void;
    dispose(): void;
  }

  export interface WebGLRenderer {
    info: { render: { calls: number; triangles: number }; memory: { geometries: number; textures: number }; programs: unknown[] | null };
    capabilities: { getMaxAnisotropy(): number };
  }
}
