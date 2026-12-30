import { Map as GlMap, addProtocol, setWorkerUrl, type FilterSpecification, type GeoJSONSource, type LngLatBoundsLike, type StyleSpecification, type AddLayerObject } from "maplibre-gl";
import { PMTiles, Protocol } from "pmtiles";
import { phoneLayers, phoneMinZoom, phonePixels, phoneStyle } from "../phone-geo.js";
import { featuresBounds, fileBounds, mapCssFile, mapMaxZoom, mapStyle, mapTilesPath, mapWorkerFile, overlayLayers, overlaySource, placesFilter, type MapBounds, type MapRoom, type MapStatus, type ShapeCollection } from "../wall-geo.js";

export type GeoMapGl = {
  status: MapStatus;
  setShapes: (overlay: string, collection: ShapeCollection) => void;
  dropShapes: (overlay: string) => void;
  fitTo: (to: "file" | ShapeCollection, padding: MapRoom) => void;
  remove: () => void;
};

export type GeoMapGlOptions = { interactive: boolean; phone: boolean; padding: number };

let protocol: Protocol | null = null;

function protocolOnce(): Protocol {
  if (protocol !== null) return protocol;
  protocol = new Protocol({ metadata: true });
  addProtocol("pmtiles", protocol.tile);
  setWorkerUrl(new URL(`./${mapWorkerFile}`, import.meta.url).href);
  return protocol;
}

function cssOnce(): void {
  if (document.querySelector("link[data-geo-map]") !== null) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = new URL(`./${mapCssFile}`, import.meta.url).href;
  link.dataset.geoMap = "";
  document.head.append(link);
}

function canDrawGl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

function boundsOf(bounds: MapBounds): LngLatBoundsLike {
  return [bounds[0][0], bounds[0][1], bounds[1][0], bounds[1][1]];
}

export const loadLongestMs = 60_000;

function loaded(map: GlMap): Promise<boolean> {
  return new Promise((resolve) => {
    const late = setTimeout(() => resolve(false), loadLongestMs);
    map.once("load", () => {
      clearTimeout(late);
      resolve(true);
    });
  });
}

export async function openGeoMapGl(box: HTMLElement, options: GeoMapGlOptions): Promise<GeoMapGl> {
  const failed = (status: MapStatus): GeoMapGl => ({ status, setShapes: () => {}, dropShapes: () => {}, fitTo: () => {}, remove: () => {} });
  const origin = location.origin;
  const tiles = protocolOnce();
  const archive = new PMTiles(`${origin}${mapTilesPath}`);
  tiles.add(archive);
  const header = await archive.getHeader().catch(() => null);
  const whole = fileBounds(header);
  if (whole === null) return failed("no-file");
  if (!canDrawGl()) return failed("no-webgl");
  cssOnce();
  let map: GlMap;
  try {
    map = new GlMap({
      container: box,
      style: (options.phone ? phoneStyle(mapStyle(origin)) : mapStyle(origin)) as unknown as StyleSpecification,
      bounds: boundsOf(whole),
      fitBoundsOptions: { padding: options.padding },
      interactive: options.interactive,
      attributionControl: { compact: false },
      pixelRatio: 1,
      ...(options.phone ? { pixelRatio: Math.min(phonePixels, window.devicePixelRatio), dragRotate: false, pitchWithRotate: false, touchPitch: false, minZoom: phoneMinZoom } : {}),
      fadeDuration: 0,
      renderWorldCopies: false,
      maxZoom: mapMaxZoom,
      refreshExpiredTiles: false,
      canvasContextAttributes: { powerPreference: "low-power", antialias: true },
    });
  } catch {
    return failed("failed");
  }
  if (options.phone) map.touchZoomRotate.disableRotation();
  if (!(await loaded(map))) {
    map.remove();
    return failed("failed");
  }
  const shown = new Map<string, ShapeCollection>();
  let places = JSON.stringify(placesFilter([]));
  const namedOnce = () => {
    const filter = placesFilter([...shown.values()]);
    if (JSON.stringify(filter) === places) return;
    places = JSON.stringify(filter);
    map.setFilter("places", filter as unknown as FilterSpecification);
  };
  return {
    status: "drawn",
    setShapes(overlay, collection) {
      const source = overlaySource(overlay);
      shown.set(overlay, collection);
      namedOnce();
      const known = map.getSource(source) as GeoJSONSource | undefined;
      if (known !== undefined) {
        known.setData(collection as unknown as Parameters<GeoJSONSource["setData"]>[0]);
        return;
      }
      map.addSource(source, { type: "geojson", data: collection as unknown as Parameters<GeoJSONSource["setData"]>[0] });
      const layers = overlayLayers(overlay);
      for (const layer of options.phone ? phoneLayers(layers) : layers) map.addLayer(layer as unknown as AddLayerObject);
    },
    dropShapes(overlay) {
      if (!shown.has(overlay)) return;
      for (const layer of overlayLayers(overlay)) if (map.getLayer(String(layer.id)) !== undefined) map.removeLayer(String(layer.id));
      map.removeSource(overlaySource(overlay));
      shown.delete(overlay);
      namedOnce();
    },
    fitTo(to, padding) {
      const bounds = to === "file" ? whole : featuresBounds(to);
      if (bounds === null) return;
      map.fitBounds(boundsOf(bounds), { padding, animate: false, maxZoom: 11 });
    },
    remove() {
      map.remove();
    },
  };
}
