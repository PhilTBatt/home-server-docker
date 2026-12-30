import { isOverlayName, overlaysMost, shapesToFeatures, type MapRoom, type MapShape, type MapStatus, type ShapeCollection } from "../wall-geo.js";
import type { GeoMapGl } from "./geo-map-gl.js";

export type { MapShape, MapStatus, MapTone, LngLat } from "../wall-geo.js";

export type GeoMapOptions = {
  interactive?: boolean;
  phone?: boolean;
  padding?: number;
  onStatus?: (status: MapStatus) => void;
};

export type GeoMap = {
  status: () => MapStatus;
  ready: Promise<MapStatus>;
  show: (overlay: string, shapes: readonly MapShape[]) => number;
  clear: (overlay: string) => void;
  fit: (to: "file" | "shapes" | readonly MapShape[], room?: MapRoom) => void;
  remove: () => void;
};

export function createGeoMap(box: HTMLElement, options: GeoMapOptions = {}): GeoMap {
  const padding = options.padding ?? 32;
  const overlays = new Map<string, ShapeCollection>();
  let status: MapStatus = "loading";
  let gl: GeoMapGl | null = null;
  let removed = false;
  let fitWanted: { to: "file" | "shapes" | ShapeCollection; room: MapRoom } | null = null;
  const tell = (next: MapStatus) => {
    status = next;
    options.onStatus?.(next);
  };
  const allShapes = (): ShapeCollection => ({ type: "FeatureCollection", features: [...overlays.values()].flatMap((one) => one.features) });
  const fitNow = () => {
    if (gl === null || fitWanted === null) return;
    gl.fitTo(fitWanted.to === "shapes" ? allShapes() : fitWanted.to, fitWanted.room);
    fitWanted = null;
  };
  const ready = import("./geo-map-gl.js")
    .then(async ({ openGeoMapGl }) => {
      if (removed) return "failed" as const;
      const opened = await openGeoMapGl(box, { interactive: options.interactive ?? false, phone: options.phone ?? false, padding });
      if (removed) {
        opened.remove();
        return opened.status;
      }
      if (opened.status === "drawn") {
        gl = opened;
        for (const [name, collection] of overlays) opened.setShapes(name, collection);
        fitNow();
      }
      tell(opened.status);
      return opened.status;
    })
    .catch(() => {
      tell("failed");
      return "failed" as const;
    });
  return {
    status: () => status,
    ready,
    show(overlay, shapes) {
      if (removed || !isOverlayName(overlay) || (!overlays.has(overlay) && overlays.size >= overlaysMost)) return 0;
      const { collection } = shapesToFeatures(shapes);
      overlays.set(overlay, collection);
      gl?.setShapes(overlay, collection);
      return collection.features.length;
    },
    clear(overlay) {
      if (!overlays.delete(overlay)) return;
      gl?.dropShapes(overlay);
    },
    fit(to, room = padding) {
      fitWanted = { to: typeof to === "string" ? to : shapesToFeatures(to).collection, room };
      fitNow();
    },
    remove() {
      if (removed) return;
      removed = true;
      overlays.clear();
      gl?.remove();
      gl = null;
    },
  };
}
