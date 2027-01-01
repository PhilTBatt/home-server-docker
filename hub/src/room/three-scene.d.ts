declare module "three" {
  export const AdditiveBlending: 2;
  export const SRGBColorSpace: "srgb";
  export const PCFShadowMap: number;

  export interface Color {
    set(value: ColorLike): this;
    lerp(other: Color, alpha: number): this;
    multiplyScalar(by: number): this;
  }

  export class Quaternion {
    copy(other: Quaternion): this;
  }

  export interface Object3D {
    visible: boolean;
    quaternion: Quaternion;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    raycast(caster: Raycaster, hits: Intersection[]): void;
  }

  export interface Light {
    color: Color;
    intensity: number;
    dispose(): void;
  }
  export interface DirectionalLight {
    target: Object3D;
    shadow: { mapSize: { set(x: number, y: number): unknown }; bias: number; normalBias: number; intensity: number; camera: { left: number; right: number; top: number; bottom: number; near: number; far: number; updateProjectionMatrix(): void } };
  }
  export class HemisphereLight extends Light {
    constructor(sky?: ColorLike, ground?: ColorLike, intensity?: number);
    groundColor: Color;
  }
  export class PointLight extends Light {
    constructor(color?: ColorLike, intensity?: number, distance?: number, decay?: number);
    distance: number;
  }

  export interface BufferGeometry {
    setIndex(index: number[]): this;
  }

  export class Texture {
    colorSpace: string;
    anisotropy: number;
    dispose(): void;
  }
  export class CanvasTexture extends Texture {
    constructor(canvas: HTMLCanvasElement);
  }

  export interface Material {
    vertexColors: boolean;
  }
  export interface MeshBasicMaterial {
    map: Texture | null;
  }

  export interface WebGLRenderer {
    shadowMap: { enabled: boolean; type: number; autoUpdate: boolean; needsUpdate: boolean };
  }
}
