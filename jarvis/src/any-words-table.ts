import { allThings, linesOf, runThings, tableOf } from "./any-words.js";
import { hubsPages } from "./stand-in-pages.js";

const wanted = process.argv.slice(2).filter((word) => !word.startsWith("-"));
const things = allThings().filter((thing) => wanted.length === 0 || wanted.some((word) => thing.id.includes(word)));
if (things.length === 0) {
  console.error(`Nothing on the list is called ${wanted.join(" or ")}.`);
  process.exitCode = 1;
} else {
  const result = await runThings(things, { pages: await hubsPages() });
  console.log(tableOf(result));
  if (wanted.length > 0) console.log(linesOf(result));
}
process.exit();
