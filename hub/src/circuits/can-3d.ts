let webgl: boolean | null = null;

export function canDraw3d(): boolean {
  if (webgl !== null) return webgl;
  webgl = false;
  if (typeof document === "undefined") return webgl;
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    webgl = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}
