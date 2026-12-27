declare module "three" {
  export interface Object3D {
    up: Vector3;
    visible: boolean;
    renderOrder: number;
  }

  export interface BufferAttribute {
    array: ArrayLike<number>;
  }

  export interface BufferGeometry {
    index: BufferAttribute | null;
    setIndex(index: BufferAttribute): this;
    addGroup(start: number, count: number, materialIndex?: number): void;
  }

  export class MeshStandardMaterial extends Material {
    constructor(options?: MaterialOptions & { roughness?: number; metalness?: number; flatShading?: boolean; emissive?: ColorLike; emissiveIntensity?: number });
    color: Color;
  }
}

declare module "three/addons/loaders/STLLoader.js" {
  import type { BufferGeometry } from "three";

  export class STLLoader {
    parse(data: ArrayBuffer | string): BufferGeometry;
  }
}
