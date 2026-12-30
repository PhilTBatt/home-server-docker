declare module "three" {
  export interface Euler {
    set(x: number, y: number, z: number, order?: "XYZ" | "ZYX"): this;
  }

  export interface Object3D {
    updateMatrixWorld(force?: boolean): void;
  }

  export class Box3 {
    min: Vector3;
    max: Vector3;
    isEmpty(): boolean;
    setFromObject(object: Object3D): this;
    union(box: Box3): this;
  }

  export class Shape {
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    quadraticCurveTo(cx: number, cy: number, x: number, y: number): this;
  }

  export class ExtrudeGeometry extends BufferGeometry {
    constructor(shape: Shape, options: { depth: number; bevelEnabled: boolean; bevelThickness: number; bevelSize: number; bevelSegments: number; curveSegments: number });
  }
}
