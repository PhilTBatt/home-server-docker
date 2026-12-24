import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startStandInEleven, standInMadeVoice, standInOldVoice, standInOtherVoice, standInSound, type ElevenFault, type StandInEleven } from "./elevenlabs-stand-in.js";
import { cleanName, codeShown, costTold, createElevenLabs, elevenFormat, elevenModels, elevenProblems, elevenUrl, ElevenProblem, hasHeader, isOtherType, keptLeast, leastBytes, looksLikeText, mostTimesTheirCost, namelessVoice, readElevenVoice, refusalOf, sampleLimits, speakLimits, speechBody, spokenLeast, wholeEnoughToKeep, type ElevenLimits } from "./elevenlabs.js";
import { instantLineList, sentencesOf } from "./line-cache.js";
import { mostOnlineVoices, onlineVoiceRate, type OnlineTrouble } from "./online-voice.js";

const servers: StandInEleven[] = [];
after(() => Promise.all(servers.map((server) => server.close())));

async function setUp(options: Parameters<typeof startStandInEleven>[0] = {}, limits?: ElevenLimits, fetcher?: typeof fetch) {
  const server = await startStandInEleven(options);
  servers.push(server);
  return { server, eleven: createElevenLabs({ key: server.key, url: server.url, speak: limits, fetcher }) };
}

const never = () => new AbortController().signal;
const voice = { id: standInMadeVoice, steady: 40 };
const line = "The house is quiet and the kettle is on.";

async function problemOf(work: Promise<unknown>): Promise<ElevenProblem> {
  return work.then(
    () => assert.fail("it should have failed"),
    (error: unknown) => {
      assert.ok(error instanceof ElevenProblem, String(error));
      return error;
    },
  );
}

test("one sentence is one request to their address, with the key in its header, and the body holds the words, the model and the two settings it listens to, and nothing else", async () => {
  const { server, eleven } = await setUp();
  assert.deepEqual(await eleven.sound(line, voice, never()), standInSound(line, standInMadeVoice));
  assert.equal(server.seen.length, 1);
  const [asked] = server.seen;
  assert.equal(asked.url, `/v1/text-to-speech/${standInMadeVoice}/stream?output_format=pcm_24000`);
  assert.equal(asked.key, server.key);
  assert.equal(asked.body, JSON.stringify({ text: line, model_id: "eleven_v4_turbo", voice_settings: { stability: 0.4, similarity_boost: 0.75 }, apply_text_normalization: "auto" }));
  assert.deepEqual(asked.headers, ["accept", "accept-encoding", "accept-language", "connection", "content-length", "content-type", "host", "sec-fetch-mode", "user-agent", "xi-api-key"]);
  assert.equal(elevenUrl, "https://api.elevenlabs.io");
  assert.equal(elevenFormat, "pcm_24000");
  assert.equal(onlineVoiceRate, 24_000);
});

test("the quicker model leaves numbers as they are unless it's told, so it's told", () => {
  assert.equal(JSON.parse(speechBody("At 5.", elevenModels.next, 0)).apply_text_normalization, "on");
  assert.equal(JSON.parse(speechBody("At 5.", elevenModels.first, 0)).apply_text_normalization, "auto");
  assert.deepEqual([JSON.parse(speechBody("x", elevenModels.first, 0)).voice_settings.stability, JSON.parse(speechBody("x", elevenModels.first, 100)).voice_settings.stability], [0, 1]);
});

test("when they won't use the first model, the same sentence goes to the other at once, and so does everything after it", async () => {
  const { server, eleven } = await setUp();
  server.always("no such model");
  assert.equal(eleven.model(), elevenModels.first);
  const both = await Promise.all([eleven.sound(line, voice, never()), eleven.sound("Another one, just as long as that.", voice, never())]);
  assert.deepEqual(both, [standInSound(line, standInMadeVoice), standInSound("Another one, just as long as that.", standInMadeVoice)]);
  assert.equal(eleven.model(), elevenModels.next);
  await eleven.sound(line, voice, never());
  assert.deepEqual(server.seen.map((one) => one.fields.model_id), [elevenModels.first, elevenModels.first, elevenModels.next, elevenModels.next, elevenModels.next]);
});

test("a refusal that might be about the model, in words he's never seen, is tried once with the other model, which he then keeps", async () => {
  const { server, eleven } = await setUp();
  server.always("model can't speak");
  assert.deepEqual(await eleven.sound(line, voice, never()), standInSound(line, standInMadeVoice));
  assert.deepEqual([eleven.model(), eleven.moved()], [elevenModels.next, { code: "model_can_not_do_text_to_speech" }]);
  for (let times = 0; times < 3; times++) await eleven.sound(line, voice, never());
  assert.deepEqual(server.seen.map((one) => one.fields.model_id), [elevenModels.first, elevenModels.next, elevenModels.next, elevenModels.next, elevenModels.next]);
});

test("when the other model is refused for the same reason it wasn't the model: he goes back to the first, and that reason is never asked about twice again", async () => {
  const { server, eleven } = await setUp();
  server.always("bad fields");
  for (let times = 0; times < 3; times++) assert.equal((await problemOf(eleven.sound(line, voice, never()))).unused, true);
  assert.deepEqual(server.seen.map((one) => one.fields.model_id), [elevenModels.first, elevenModels.next, elevenModels.first, elevenModels.first]);
  assert.deepEqual([eleven.model(), eleven.moved()], [elevenModels.first, null]);
  server.always("model can't speak");
  assert.deepEqual(await eleven.sound(line, voice, never()), standInSound(line, standInMadeVoice), "another reason is still tried");
  assert.equal(server.seen.length, 6);
});

test("he keeps to the other model only once it has made a sound, so one odd refusal and a bad second try can't leave him on one that never works", async () => {
  const odd = (status: number, code: string) => new Response(JSON.stringify({ detail: { code, message: "no" } }), { status });
  const second: Record<string, (signal: AbortSignal) => Promise<Response>> = {
    "refused for another reason": async () => odd(400, "unsupported_model"),
    dropped: async () => { throw new TypeError("fetch failed"); },
    "cut off": (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
  };
  for (const [how, answer] of Object.entries(second)) {
    const asked: string[] = [];
    const eleven = createElevenLabs({ key: "x", fetcher: (async (_url: string, init: RequestInit) => {
      const { model_id: model, text } = JSON.parse(String(init.body)) as { model_id: string; text: string };
      asked.push(model);
      if (model === elevenModels.next) return answer(init.signal as AbortSignal);
      return asked.length === 1 ? odd(422, "bad_request") : new Response(new Uint8Array(standInSound(text, standInMadeVoice)));
    }) as unknown as typeof fetch });
    const stop = new AbortController();
    setTimeout(() => stop.abort(new Error("he was cut off")), 30);
    await assert.rejects(eleven.sound(line, voice, stop.signal));
    assert.deepEqual([eleven.model(), eleven.moved()], [elevenModels.first, null], how);
    for (let times = 0; times < 3; times++) assert.deepEqual(await eleven.sound(line, voice, never()), standInSound(line, standInMadeVoice), how);
    assert.deepEqual(asked, [elevenModels.first, elevenModels.next, elevenModels.first, elevenModels.first, elevenModels.first], how);
  }
});

test("once the first model has worked, one odd refusal goes to the other for that sentence alone; two running, or one that names the model, and he keeps the other", async () => {
  const { server, eleven } = await setUp();
  const speak = async () => assert.deepEqual(await eleven.sound(line, voice, never()), standInSound(line, standInMadeVoice));
  await speak();
  for (let times = 0; times < 2; times++) {
    server.next("model can't speak");
    await speak();
    assert.deepEqual([eleven.model(), eleven.moved()], [elevenModels.first, null]);
    await speak();
  }
  server.next("model can't speak");
  await speak();
  server.next("model can't speak");
  await speak();
  assert.deepEqual([eleven.model(), eleven.moved()], [elevenModels.next, { code: "model_can_not_do_text_to_speech" }]);
  const named = await setUp();
  await named.eleven.sound(line, voice, never());
  named.server.next("no such model");
  await named.eleven.sound(line, voice, never());
  assert.deepEqual([named.eleven.model(), named.eleven.moved()], [elevenModels.next, { code: "unsupported_model" }]);
});

test("a refusal that's plainly about the key, the credits or the voice, or that isn't theirs at all, is never tried with the other model", async () => {
  const { server, eleven } = await setUp();
  const plain: ElevenFault[] = ["bad key", "bad key, old shape", "no permission", "no permission, old shape", "no credits", "no credits, old shape", "no such voice", "too many at once", "too many a minute", "busy", "broken", "redirect", "json", "mp3", "phone sound", "dropped"];
  for (const fault of plain) {
    server.next(fault);
    await problemOf(eleven.sound(line, voice, never()));
  }
  assert.ok(server.seen.every((one) => one.fields.model_id === elevenModels.first));
  assert.equal(server.seen.length, plain.length);
});

test("a refusal is judged by its code before its number, in every shape they use, and by its number when there's no code", () => {
  const detail = (fields: unknown) => JSON.stringify({ detail: fields });
  const cases: [number, string, OnlineTrouble, boolean?][] = [
    [401, detail({ code: "invalid_api_key" }), "key"],
    [401, detail({ status: "invalid_api_key" }), "key"],
    [403, detail({ code: "insufficient_permissions", status: "x" }), "key"],
    [401, detail({ status: "missing_permissions" }), "key"],
    [401, detail({ status: "quota_exceeded" }), "plan"],
    [400, detail({ status: "quota_exceeded" }), "plan"],
    [402, detail({ code: "insufficient_credits" }), "plan"],
    [402, detail({ code: "something_new" }), "plan"],
    [403, detail({ code: "subscription_required" }), "plan", true],
    [403, detail({ code: "feature_not_available" }), "plan", true],
    [403, detail({ code: "api_key_credit_limit" }), "plan"],
    [404, detail({ code: "voice_not_found" }), "voice-gone"],
    [403, detail({ code: "voice_access_denied" }), "voice-gone"],
    [400, detail({ code: "invalid_voice_id" }), "voice-gone"],
    [404, detail({ code: "model_not_found" }), "away", true],
    [400, detail({ code: "unsupported_model" }), "away", true],
    [403, detail({ code: "model_access_denied" }), "away", true],
    [400, detail({ status: "model_can_not_do_text_to_speech" }), "away", true],
    [503, detail({ code: "model_overloaded" }), "away"],
    [403, detail({ code: "model_restricted" }), "away", true],
    [404, detail({ status: "model_retired" }), "away", true],
    [400, detail({ code: "bad_request" }), "away", true],
    [429, detail({ code: "concurrent_limit_exceeded" }), "away"],
    [429, detail({ status: "too_many_concurrent_requests" }), "away"],
    [429, detail({ code: "rate_limit_exceeded" }), "away"],
    [429, detail({ code: "system_busy" }), "away"],
    [400, detail({ code: "max_character_limit_exceeded" }), "away", true],
    [422, detail([{ loc: ["body"], msg: "x", type: "y" }]), "away", true],
    [401, detail("a string"), "key"],
    [403, detail({ message: "blocked address" }), "key", true],
    [404, detail({}), "voice-gone", true],
    [401, "<html>no</html>", "key"],
    [402, "", "plan"],
    [403, "<html>blocked</html>", "away"],
    [404, "<html>lost</html>", "away"],
    [500, "<html>oops</html>", "away"],
    [503, detail({ code: "maintenance" }), "away"],
    [302, "", "away"],
    [500, "[1]", "away"],
  ];
  for (const [status, body, trouble, model = false] of cases) {
    const { code: _code, ...judged } = refusalOf(status, body);
    assert.deepEqual(judged, { trouble, model }, `${status} ${body}`);
  }
});

test("their word for a refusal is passed on only if it's small letters and underscores, 60 at most, and never the key", async () => {
  const word = (code: unknown, key?: string) => refusalOf(400, JSON.stringify({ detail: { code } }), key).code;
  assert.equal(word("model_can_not_do_text_to_speech"), "model_can_not_do_text_to_speech");
  assert.equal(word("a".repeat(60)), "a".repeat(60));
  for (const odd of ["a".repeat(61), "", "Bad", "bad key", "key123", "<b>", "bad\nkey", "caf\u00e9", 5, null, { a: 1 }]) assert.equal(word(odd), null, String(odd));
  assert.deepEqual([word("sk_secret", "sk_secret"), word("not_sk_secret_x", "sk_secret"), word("secret", "sk_secret"), codeShown("busy", "sk_secret")], [null, null, null, "busy"]);
  const { server, eleven } = await setUp();
  for (const [fault, code] of [["bad key", "invalid_api_key"], ["no credits, old shape", "quota_exceeded"], ["busy", "system_busy"], ["bad fields", null], ["broken", null], ["dropped", null]] as const) {
    server.next(...(fault === "bad fields" ? [fault, fault] : [fault]));
    assert.equal((await problemOf(eleven.sound(line, voice, never()))).code, code, fault);
  }
});

test("every way it can fail is one of his own fixed words: never theirs, which can echo the key back", async () => {
  const wants: [ElevenFault, OnlineTrouble, boolean][] = [
    ["bad key", "key", true],
    ["bad key, old shape", "key", true],
    ["no permission", "key", true],
    ["no permission, old shape", "key", true],
    ["no credits", "plan", true],
    ["no credits, old shape", "plan", true],
    ["no such voice", "voice-gone", true],
    ["too many at once", "away", true],
    ["too many at once, old shape", "away", true],
    ["too many a minute", "away", true],
    ["busy", "away", true],
    ["bad fields", "away", true],
    ["broken", "away", true],
    ["redirect", "away", false],
    ["json", "away", false],
    ["mp3", "away", false],
    ["phone sound", "away", false],
    ["dropped", "away", false],
    ["ends early", "away", false],
  ];
  const { server, eleven } = await setUp();
  for (const [fault, trouble, unused] of wants) {
    server.next(...(fault === "bad fields" ? [fault, fault] : [fault]));
    const problem = await problemOf(eleven.sound(line, voice, never()));
    assert.deepEqual([problem.trouble, problem.unused, problem.message], [trouble, unused, elevenProblems[trouble as "key"]], fault);
    assert.ok(!`${problem.stack}${JSON.stringify(problem)}${String(problem.cause)}`.includes(server.key), fault);
  }
});

test("a redirect is never followed, so the key and the words only go to them", async () => {
  const { server, eleven } = await setUp();
  server.next("redirect");
  await problemOf(eleven.sound(line, voice, never()));
  assert.equal(server.elsewhere, 0);
  const asked: RequestInit[] = [];
  const { server: other, eleven: watched } = await setUp({}, undefined, (url, init) => {
    asked.push(init as RequestInit);
    return fetch(url, init);
  });
  await watched.sound(line, voice, never());
  await watched.voices(never());
  assert.deepEqual(asked.map((init) => init.redirect), ["error", "error", "error"]);
  assert.equal(other.lists.length, 2);
});

test("he gives up on a slow start, on a gap half way and on a sentence that takes too long in all, and each closes the request", async () => {
  assert.deepEqual(speakLimits, { startMs: 1_200, gapMs: 1_500, wholeMs: 10_000 });
  assert.ok(sampleLimits.wholeMs < 12_000);
  const timed = async (fault: ElevenFault | null, limits: ElevenLimits, pace?: { firstMs: number; timesSpeaking: number }) => {
    const { server, eleven } = await setUp({ pace, slowMs: 5_000 }, limits);
    server.next(fault);
    const since = performance.now();
    assert.equal((await problemOf(eleven.sound(line, voice, never()))).trouble, "away");
    const took = performance.now() - since;
    for (let waited = 0; !server.seen[0].closed && waited < 40; waited++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(server.seen[0].closed, true);
    return took;
  };
  const slow = await timed("slow start", { startMs: 60, gapMs: 3_000, wholeMs: 4_000 });
  assert.ok(slow < 1_500, `slow start ${slow}`);
  const stalled = await timed("stalls", { startMs: 1_500, gapMs: 60, wholeMs: 4_000 });
  assert.ok(stalled < 1_500, `stall ${stalled}`);
  const long = await timed(null, { startMs: 3_000, gapMs: 3_000, wholeMs: 120 }, { firstMs: 1, timesSpeaking: 1 });
  assert.ok(long < 1_500, `in all ${long}`);
});

test("cutting him off stops the request there and then, with the caller's own reason and no failure", async () => {
  const { server, eleven } = await setUp();
  server.next("stalls");
  const off = new AbortController();
  let begun = 0;
  const speaking = eleven.sound(line, voice, off.signal, () => {
    begun++;
    off.abort(new Error("cut off"));
  });
  await assert.rejects(speaking, { message: "cut off" });
  assert.equal(begun, 1);
  await assert.rejects(eleven.sound(line, voice, off.signal), { message: "cut off" });
  assert.equal(server.seen.length, 1);
});

test("a sound far too short for its words, or a page of text sent as if it were sound, isn't spoken", async () => {
  assert.deepEqual([spokenLeast, keptLeast], [{ msPerLetter: 45, lettersFree: 6 }, { msPerLetter: 55, lettersFree: 3 }]);
  assert.equal(leastBytes("Done."), 0);
  assert.equal(leastBytes("Yes, of course"), 5 * 45 * 48);
  assert.equal(leastBytes("abcdefghijklm"), 7 * 45 * 48);
  assert.equal(leastBytes("At 12:30 on 23/12/2026"), 0);
  assert.equal(looksLikeText(new TextEncoder().encode('{"detail": "no"}')), true);
  assert.equal(looksLikeText(new TextEncoder().encode("ok")), true);
  assert.equal(looksLikeText(new Uint8Array(200)), false);
  assert.equal(looksLikeText(standInSound(line, standInMadeVoice)), false);
  assert.equal(looksLikeText(new Uint8Array(0)), false);
  const { server, eleven } = await setUp();
  for (const [fault, words] of [["json", "Done."], ["ends early", line]] as const) {
    server.next(fault);
    assert.equal((await problemOf(eleven.sound(words, voice, never()))).trouble, "away", fault);
  }
});

test("nobody at the address means nothing was used, and it's put the same way as any other silence", async () => {
  const { server } = await setUp();
  await server.close();
  const problem = await problemOf(createElevenLabs({ key: server.key, url: server.url }).sound(line, voice, never()));
  assert.deepEqual([problem.trouble, problem.unused], ["away", true]);
});

test("the voices are the account's own from both pages, designed ones first, without the old defaults, and nothing but a cleaned name, a few words and the id", async () => {
  const { server, eleven } = await setUp();
  assert.deepEqual(await eleven.voices(never()), [
    { id: standInMadeVoice, name: "The house voice", about: "A dry, unhurried voice", made: true },
    { id: standInOtherVoice, name: "Second voice", about: "British, male", made: false },
  ]);
  assert.deepEqual(server.lists, ["?page_size=100&include_total_count=false", "?page_size=100&include_total_count=false&next_page_token=page%20two"]);
  assert.ok(!JSON.stringify(await eleven.voices(never())).includes(standInOldVoice));
  const wrong = createElevenLabs({ key: [...server.key].reverse().join(""), url: server.url });
  assert.equal((await problemOf(wrong.voices(never()))).trouble, "key");
});

test("only two pages are read and at most sixty voices kept, however many there are", async () => {
  let asked = 0;
  const many = async () => {
    asked++;
    return new Response(JSON.stringify({ voices: Array.from({ length: 100 }, (_unused, at) => ({ voice_id: `voice${String(asked * 1_000 + at).padStart(8, "0")}`, name: "Same" })), has_more: true, next_page_token: "more" }));
  };
  assert.equal((await createElevenLabs({ key: "x", fetcher: many as unknown as typeof fetch }).voices(never())).length, mostOnlineVoices);
  assert.equal(asked, 2);
});

test("a reply with far too much in it is given up on, and only the start of a refusal is read", async () => {
  const replying = (response: () => Response) => createElevenLabs({ key: "x", fetcher: (async () => response()) as unknown as typeof fetch });
  let pulled = 0;
  const long = () => new Response(new ReadableStream({ pull: (to) => (pulled++ < 200 ? to.enqueue(new Uint8Array(100_000)) : to.close()) }));
  assert.equal((await problemOf(replying(long).sound(line, voice, never()))).trouble, "away");
  assert.ok(pulled < 70, `${pulled}`);
  assert.equal((await replying(() => new Response(new Uint8Array(9_601))).sound("Yes.", voice, never())).length, 9_600, "half a sample at the end is dropped");
  const refusing = (padding: number) => () => new Response(JSON.stringify({ detail: { code: "insufficient_credits", message: "x".repeat(padding) } }), { status: 500 });
  assert.equal((await problemOf(replying(refusing(10)).sound(line, voice, never()))).trouble, "plan");
  assert.equal((await problemOf(replying(refusing(100_000)).sound(line, voice, never()))).trouble, "away");
});

test("a voice's name and description are data: cleaned, capped and never a link", () => {
  assert.equal(readElevenVoice({ voice_id: "short", name: "x" }), null);
  assert.equal(readElevenVoice({ voice_id: standInMadeVoice, category: "premade" }), null);
  assert.deepEqual(readElevenVoice({ voice_id: standInMadeVoice, name: null, labels: null, description: null }), { id: standInMadeVoice, name: namelessVoice, about: null, made: false });
  const long = readElevenVoice({ voice_id: standInMadeVoice, name: "n".repeat(400), description: `\u200b${"d ".repeat(400)}`, category: "generated", preview_url: "https://x.example/p.mp3" });
  assert.equal(long?.name.length, 40);
  assert.ok((long?.about?.length ?? 0) <= 80 && (long?.about ?? "").startsWith("d d"));
  assert.deepEqual(Object.keys(long ?? {}), ["id", "name", "about", "made"]);
  assert.equal(cleanName("a\u202eb\nc", 40), "a b c");
});

const soundOf = (seconds: number) => new Uint8Array(Math.round(seconds * onlineVoiceRate) * 2);

test("quick speech always passes for real, one word or ninety: 22 characters a second is played and kept, for every line he keeps", () => {
  for (const words of ["Done.", "Yes, sir.", "Which word?", "Straight through, sir.", "Through there.", "Testham, sir.", ...instantLineList().flatMap(sentencesOf)]) {
    const quick = soundOf(words.length / 22);
    assert.ok(quick.length >= leastBytes(words), `${words} played`);
    assert.ok(wholeEnoughToKeep(words, quick), `${words} kept`);
  }
});

test("a third of a line isn't played, and half of one of 40 characters or more, said at an ordinary pace, is never kept", () => {
  for (const words of instantLineList().flatMap(sentencesOf).filter((one) => one.length >= 40)) {
    const ordinary = words.length / 14;
    assert.ok(!wholeEnoughToKeep(words, soundOf(ordinary / 2)), words);
    if (words.length >= 60) assert.ok(soundOf(ordinary / 3).length < leastBytes(words), words);
  }
});

test("sound that isn't raw is refused by its own first bytes or by a label for another kind, and raw sound is taken whatever harmless label it has", async () => {
  for (const start of ["ID3\u0004", "RIFF", "OggS", "fLaC"]) assert.equal(hasHeader(Buffer.from(`${start}more`, "latin1")), true, start);
  for (const frame of [[0xff, 0xfb, 0x90], [0xff, 0xf3, 0x84], [0xff, 0xe3, 0x18]]) assert.equal(hasHeader(new Uint8Array([...frame, 0])), true, String(frame));
  for (const quiet of [[0, 0, 0, 0], [0xff, 0xff, 0xfe, 0xff], [0x01, 0x00, 0xff, 0xff], []]) assert.equal(hasHeader(new Uint8Array(quiet)), false, String(quiet));
  for (const type of ["audio/basic", "audio/x-mulaw", "audio/ogg; codecs=opus", "application/json", "text/html; charset=utf-8", "audio/opus"]) assert.equal(isOtherType(type), true, type);
  for (const type of [null, "", "audio/pcm", "audio/L16;rate=24000", "application/octet-stream", "audio/mpeg", "audio/wav"]) assert.equal(isOtherType(type), false, String(type));
  const replying = (type: string, body: Uint8Array<ArrayBuffer>) => createElevenLabs({ key: "x", fetcher: (async () => new Response(body, { headers: { "content-type": type } })) as unknown as typeof fetch });
  const raw = new Uint8Array(standInSound(line, standInMadeVoice));
  for (const type of ["audio/pcm", "audio/mpeg", "application/octet-stream"]) assert.deepEqual(await replying(type, raw).sound(line, voice, never()), raw, type);
  const problem = await problemOf(replying("audio/pcm", new Uint8Array([0x49, 0x44, 0x33, ...raw])).sound(line, voice, never()));
  assert.deepEqual([problem.trouble, problem.unused], ["away", false]);
});

test("what they say a sentence cost is passed on when it's a sane whole number, and never for a refusal", async () => {
  assert.deepEqual(["40", " 80 ", "1", String(40 * mostTimesTheirCost)].map((told) => costTold(told, 40)), [40, 80, 1, 800]);
  for (const odd of [null, "", "0", "-5", "4.5", "1e3", "lots", "12345678", String(40 * mostTimesTheirCost + 1)]) assert.equal(costTold(odd, 40), null, String(odd));
  const { server, eleven } = await setUp();
  const told: number[] = [];
  const speak = () => eleven.sound(line, voice, never(), undefined, undefined, (cost) => void told.push(cost));
  await speak();
  server.charging(2);
  server.next("busy", "model can't speak");
  await problemOf(speak());
  await speak();
  assert.deepEqual(told, [line.length, line.length * 2]);
});
