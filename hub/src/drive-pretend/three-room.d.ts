declare module "three" {
  export const ACESFilmicToneMapping: number;
  export const RepeatWrapping: number;
  export const LinearFilter: number;
  export const LinearMipmapLinearFilter: number;

  export interface Texture {
    wrapS: number;
    wrapT: number;
    magFilter: number;
    minFilter: number;
    channel: number;
    generateMipmaps: boolean;
  }

  export class DataTexture extends Texture {
    constructor(data: Uint8Array, width: number, height: number);
  }

  export interface MeshBasicMaterial {
    lightMap: Texture | null;
    lightMapIntensity: number;
  }

  export interface Light {
    color: Color;
    intensity: number;
  }

  export interface DirectionalLight {
    target: Object3D;
  }

  export interface WebGLRenderer {
    toneMapping: number;
    toneMappingExposure: number;
    capabilities: { getMaxAnisotropy(): number };
  }
}
