declare module "three" {
  export interface Object3D {
    matrixAutoUpdate: boolean;
    up: Vector3;
  }

  export interface Matrix4 {
    fromArray(array: ArrayLike<number>): this;
  }

  export interface BufferGeometry {
    setIndex(index: BufferAttribute): this;
  }

  export interface BufferAttribute {
    array: ArrayLike<number>;
  }

  export interface Material {
    polygonOffset: boolean;
    polygonOffsetFactor: number;
    polygonOffsetUnits: number;
  }
}
