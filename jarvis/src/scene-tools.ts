export const sceneReadTools = ["get_scenes"];
export const sceneActionTools = ["set_scene"];

export function setSceneText(input: unknown): string {
  const scene = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>).scene : null;
  return typeof scene === "string" && /^[a-z0-9]+(?:[ -][a-z0-9]+){0,2}$/.test(scene) ? `set the room's ${scene.replace(/-/g, " ")} scene, its lights and its music` : "set a room scene";
}
