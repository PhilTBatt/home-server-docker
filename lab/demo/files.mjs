import { dayFiles } from "./files-day.mjs";
import { makingFiles } from "./files-making.mjs";

export async function fillFiles(kit) {
  await dayFiles(kit);
  await makingFiles(kit);
}
