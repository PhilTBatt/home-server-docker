declare module "three" {
  export const BackSide: 1;
  export const DoubleSide: 2;
  export type Side = 0 | 1 | 2;
  export type ColorLike = string | number | Color;

  export class Color {
    constructor(value?: ColorLike);
    getHexString(): string;
  }

  export class Vector2 {
    constructor(x?: number, y?: number);
    x: number;
    y: number;
  }

  export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
    set(x: number, y: number, z: number): this;
    copy(other: Vector3): this;
    clone(): Vector3;
    project(camera: Camera): this;
  }

  export class Euler {
    x: number;
    y: number;
    z: number;
    order: string;
  }

  export class Object3D {
    position: Vector3;
    rotation: Euler;
    scale: Vector3;
    parent: Object3D | null;
    children: Object3D[];
    userData: Record<string, unknown>;
    add(...objects: Object3D[]): this;
    remove(...objects: Object3D[]): this;
    traverse(callback: (object: Object3D) => void): void;
  }

  export class Group extends Object3D {}
  export class Scene extends Object3D {}

  export class Camera extends Object3D {
    lookAt(target: Vector3): void;
  }

  export class PerspectiveCamera extends Camera {
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    aspect: number;
    updateProjectionMatrix(): void;
  }

  export class Light extends Object3D {}
  export class AmbientLight extends Light {
    constructor(color?: ColorLike, intensity?: number);
  }
  export class DirectionalLight extends Light {
    constructor(color?: ColorLike, intensity?: number);
  }

  export class BufferAttribute {
    constructor(array: ArrayLike<number>, itemSize: number);
    count: number;
    needsUpdate: boolean;
    setXYZ(index: number, x: number, y: number, z: number): this;
    getX(index: number): number;
    getY(index: number): number;
    getZ(index: number): number;
  }
  export class Float32BufferAttribute extends BufferAttribute {
    constructor(array: number[], itemSize: number);
  }

  export class BufferGeometry {
    setFromPoints(points: Vector3[]): this;
    setAttribute(name: string, attribute: BufferAttribute): this;
    getAttribute(name: string): BufferAttribute;
    dispose(): void;
  }
  export class BoxGeometry extends BufferGeometry {
    constructor(width?: number, height?: number, depth?: number);
    parameters: { width: number; height: number; depth: number };
  }
  export class SphereGeometry extends BufferGeometry {
    constructor(radius?: number, widthSegments?: number, heightSegments?: number);
    parameters: { radius: number };
  }
  export class EdgesGeometry extends BufferGeometry {
    constructor(geometry: BufferGeometry);
  }

  export type MaterialOptions = { color?: ColorLike; transparent?: boolean; opacity?: number; side?: Side; depthWrite?: boolean; blending?: number; vertexColors?: boolean; visible?: boolean };
  export class Material {
    transparent: boolean;
    opacity: number;
    side: Side;
    dispose(): void;
  }
  export class MeshBasicMaterial extends Material {
    constructor(options?: MaterialOptions);
    color: Color;
  }
  export class MeshLambertMaterial extends Material {
    constructor(options?: MaterialOptions);
    color: Color;
  }
  export class LineBasicMaterial extends Material {
    constructor(options?: MaterialOptions);
    color: Color;
  }

  export class Mesh extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material | Material[]);
    geometry: BufferGeometry;
    material: Material | Material[];
  }
  export class Line extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material);
    geometry: BufferGeometry;
    material: Material;
  }
  export class LineSegments extends Line {}
  export class LineLoop extends Line {}

  export class Plane {
    constructor(normal?: Vector3, constant?: number);
  }
  export class Ray {
    intersectPlane(plane: Plane, target: Vector3): Vector3 | null;
  }
  export type Intersection = { distance: number; object: Object3D };
  export class Raycaster {
    ray: Ray;
    setFromCamera(coords: Vector2, camera: Camera): void;
    intersectObjects(objects: Object3D[], recursive?: boolean): Intersection[];
  }

  export class WebGLRenderer {
    constructor(parameters?: { canvas?: HTMLCanvasElement; context?: unknown; antialias?: boolean; alpha?: boolean; powerPreference?: "default" | "high-performance" | "low-power" });
    domElement: HTMLCanvasElement;
    setPixelRatio(value: number): void;
    setClearColor(color: ColorLike, alpha?: number): void;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    render(scene: Object3D, camera: Camera): void;
    forceContextLoss(): void;
    dispose(): void;
  }
}
