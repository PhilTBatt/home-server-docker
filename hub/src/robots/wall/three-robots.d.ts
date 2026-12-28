declare module "three" {
  export const PCFShadowMap: number;
  export const NearestFilter: number;

  export interface Vector3 {
    setScalar(value: number): this;
  }

  export interface Euler {
    set(x: number, y: number, z: number): this;
  }

  export interface MeshStandardMaterial {
    map: Texture | null;
  }

  export interface Quaternion {
    set(x: number, y: number, z: number, w: number): this;
  }

  export interface Object3D {
    castShadow: boolean;
    receiveShadow: boolean;
  }

  export interface PerspectiveCamera {
    setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void;
    updateMatrixWorld(): void;
  }

  export interface WebGLRenderer {
    shadowMap: { enabled: boolean; type: number };
  }

  export class SpotLight extends Light {
    constructor(color?: ColorLike, intensity?: number, distance?: number, angle?: number, penumbra?: number, decay?: number);
    target: Object3D;
    shadow: { mapSize: { set(x: number, y: number): unknown }; radius: number; bias: number; camera: { near: number; far: number } };
  }

  export class ShadowMaterial extends Material {
    constructor(options?: MaterialOptions);
  }

  export class ShaderMaterial extends Material {
    constructor(options: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string; transparent?: boolean; depthWrite?: boolean });
    uniforms: Record<string, { value: unknown }>;
  }

  export class TorusGeometry extends BufferGeometry {
    constructor(radius?: number, tube?: number, sides?: number, round?: number);
  }
}

declare module "three/examples/jsm/geometries/RoundedBoxGeometry.js" {
  import type { BufferGeometry } from "three";
  export class RoundedBoxGeometry extends BufferGeometry {
    constructor(width?: number, height?: number, depth?: number, segments?: number, radius?: number);
  }
}
