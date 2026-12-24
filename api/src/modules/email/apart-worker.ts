import { parentPort } from "node:worker_threads";
import type { ApartAnswer, ApartAsked } from "./apart.js";
import { wordsGiven } from "./words.js";

const answer = (told: ApartAnswer) => parentPort?.postMessage(told);

parentPort?.on("message", ({ id, given }: ApartAsked) => {
  void wordsGiven(given).then(
    (words) => answer({ id, words }),
    () => answer({ id, words: null }),
  );
});

answer("ready");
