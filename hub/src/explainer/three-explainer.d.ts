declare module "three" {
  export const FrontSide: 0;
  export const AddEquation: 100;
  export const OneFactor: 201;
  export const OneMinusSrcAlphaFactor: 205;
  export const CustomBlending: 5;
  export const NoBlending: 0;
  export const GLSL3: "300 es";
  export const FloatType: 1015;
  export const HalfFloatType: 1016;
  export const UnsignedIntType: 1014;
  export const RGBAFormat: 1023;
  export const NearestFilter: 1003;
  export const LinearFilter: 1006;
  export const ClampToEdgeWrapping: 1001;
  export const LessEqualCompare: 515;

  export type Uniform3 = { value: unknown };

  export interface Vector2 {
    set(x: number, y: number): this;
  }
  export class Vector4 {
    constructor(x?: number, y?: number, z?: number, w?: number);
    x: number;
    y: number;
    z: number;
    w: number;
    set(x: number, y: number, z: number, w: number): this;
  }
  export interface Matrix4 {
    copy(other: Matrix4): this;
  }
  export class Matrix4 {
    constructor();
  }
  export interface Object3D {
    matrix: Matrix4;
    matrixWorldAutoUpdate: boolean;
    frustumCulled: boolean;
  }

  export class Sphere {
    constructor(centre?: Vector3, radius?: number);
  }
  export interface BufferGeometry {
    boundingSphere: Sphere | null;
  }

  export class RawShaderMaterial extends Material {
    constructor(options: { uniforms?: Record<string, Uniform3>; vertexShader: string; fragmentShader: string; glslVersion?: string; defines?: Record<string, unknown> } & Record<string, unknown>);
    uniforms: Record<string, Uniform3>;
  }

  export class Texture {
    minFilter: number;
    magFilter: number;
    needsUpdate: boolean;
    generateMipmaps: boolean;
    dispose(): void;
  }
  export class DataTexture extends Texture {
    constructor(data: ArrayBufferView, width: number, height: number, format?: number, type?: number);
  }
  export class CanvasTexture extends Texture {
    constructor(canvas: HTMLCanvasElement);
  }
  export class DepthTexture extends Texture {
    constructor(width: number, height: number, type?: number);
    compareFunction: number | null;
  }
  export class WebGLRenderTarget {
    constructor(width: number, height: number, options?: Record<string, unknown>);
    texture: Texture;
    depthTexture: DepthTexture | null;
    dispose(): void;
  }

  export interface WebGLRenderer {
    autoClear: boolean;
    getContext(): WebGL2RenderingContext;
    setRenderTarget(target: WebGLRenderTarget | null): void;
    clear(colour?: boolean, depth?: boolean, stencil?: boolean): void;
  }
}
