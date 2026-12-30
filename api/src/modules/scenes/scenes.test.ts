import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { LightAdapter, LightChange, RoomLight } from "../lights/adapter.js";
import { createRoom } from "../lights/room.js";
import type { Projector } from "../projector/projector.js";
import { SpotifyProblem } from "../spotify/auth.js";
import { applyScene, lightsOffSays, noDeviceSays, spotifyOffSays, spotifySignedOutSays, tvOffSays, type SceneDeps } from "./apply.js";
import { scenesStore } from "./privacy.js";
import { builtIn, createSceneStore, mostScenes, readMusicUri, readSceneBody, readScenesFile, type Scene, type SceneBody } from "./scenes.js";

const playlist = "spotify:playlist:0123456789abcdefghijkl";
const film: SceneBody = { name: "film night", lights: [{ target: "ceiling", on: false }, { target: "desk", on: true, brightness: 20, warmth: 100 }], tv: { id: "bedroom", on: true }, music: { play: playlist, device: "Desk speaker", volume: 30 } };

async function fileIn(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), "scenes-")), "scenes.json");
}

function fakeLight(id: string, role: RoomLight["role"], answers = true): RoomLight & { sets: LightChange[] } {
  const sets: LightChange[] = [];
  const adapter: LightAdapter = { kind: role === "strip" ? "strip" : "bulb", read: async () => null, set: async (change) => (sets.push(change), answers) };
  return { id, name: id, role, adapter, sets };
}

function fakeTv(refuse = false): Projector & { presses: boolean[] } {
  const presses: boolean[] = [];
  return { presses, start: async () => {}, status: () => ({ paired: true, pairedAt: null, busy: null, on: null, onSeenAt: null, problem: null }), pair: () => "busy", code: async () => "failed", power: async (on) => (presses.push(on), refuse ? { refused: "not paired" } : { sent: true, was: null, on }), open: async () => ({ refused: "no" }), forget: async () => {}, close: () => {} };
}

function fakeSpotify(options: { signedIn?: boolean; fail?: Error } = {}) {
  const calls: string[] = [];
  const done = { done: true as const };
  const act = async (what: string) => {
    calls.push(what);
    if (options.fail !== undefined) throw options.fail;
    return done;
  };
  return { calls, signedIn: async () => options.signedIn !== false, client: { devices: async () => ({ devices: [{ id: "dev1", name: "Desk Speaker", type: "Speaker", active: false, volumePercent: 40, supportsVolume: true, restricted: false, privateSession: false }] }), play: (uri: string | undefined, device: string | undefined) => act(`play ${uri} ${device}`), pause: (device: string | undefined) => act(`pause ${device}`), volume: (percent: number, device: string | undefined) => act(`volume ${percent} ${device}`) } };
}

const shown = (body: SceneBody): Scene => ({ ...body, id: body.name.replace(/ /g, "-"), builtIn: false, changed: false });

test("a scene's shape is read strictly, and a Spotify link becomes a playlist or album and nothing else", () => {
  assert.deepEqual(readSceneBody({ name: " Film  Night ", lights: film.lights, tv: film.tv, music: { play: "https://open.spotify.com/playlist/0123456789abcdefghijkl?si=abc123", device: " Desk speaker ", volume: 30 } }, true), film);
  assert.deepEqual(readSceneBody({ name: "quiet", lights: [], tv: null, music: { play: null } }, true), { name: "quiet", lights: [], tv: null, music: { play: null, device: null, volume: null } });
  assert.deepEqual([readMusicUri("spotify:album:0123456789abcdefghijkl"), readMusicUri("https://open.spotify.com/intl-de/album/0123456789abcdefghijkl"), readMusicUri("spotify:track:0123456789abcdefghijkl"), readMusicUri("https://open.spotify.com.evil.example/playlist/0123456789abcdefghijkl"), readMusicUri("http://open.spotify.com/playlist/0123456789abcdefghijkl"), readMusicUri("https://open.spotify.com/playlist/short")], ["spotify:album:0123456789abcdefghijkl", "spotify:album:0123456789abcdefghijkl", null, null, null, null]);
  const bad: unknown[] = [null, [], {}, { name: "x", lights: [], tv: null, music: null }, { ...film, name: "Scene" }, { ...film, name: "bedtime" }, { ...film, name: "a b c d" }, { ...film, name: "x".repeat(25) }, { ...film, name: "film!" }, { ...film, extra: 1 }, { ...film, lights: [{ target: "desk", on: true, effect: 9 }] }, { ...film, lights: [{ target: "desk", on: false, brightness: 10 }] }, { ...film, lights: [{ target: "desk", on: true, warmth: 10, colour: "red" }] }, { ...film, lights: [{ target: "desk", on: true }, { target: "desk", on: false }] }, { ...film, lights: [{ target: "../etc", on: true }] }, { ...film, lights: Array.from({ length: 21 }, (_, i) => ({ target: `l${i}`, on: true })) }, { ...film, tv: { id: "Bedroom TV", on: true } }, { ...film, tv: { id: "bedroom", on: true, open: "https://example.com" } }, { ...film, music: { play: "https://example.com/playlist", device: null, volume: null } }, { ...film, music: { play: playlist, device: "<script>", volume: null } }, { ...film, music: { play: playlist, device: null, volume: 101 } }, { ...film, music: { play: playlist, uri: "x" } }];
  for (const one of bad) assert.equal(readSceneBody(one, true), null, JSON.stringify(one));
  assert.equal(readSceneBody({ ...film, music: { play: "https://open.spotify.com/playlist/0123456789abcdefghijkl", device: null, volume: null } }), null, "a saved file holds only the short form, never a link");
  assert.equal(readScenesFile(JSON.stringify({ v: 1, scenes: [film] }))?.length, 1);
  for (const text of ["", "[]", JSON.stringify({ v: 2, scenes: [] }), JSON.stringify({ v: 1, scenes: [film, film] }), JSON.stringify({ v: 1, scenes: [{ ...film, extra: true }] }), JSON.stringify({ v: 1, scenes: [], more: 1 })]) assert.equal(readScenesFile(text), null, text);
});

test("a scene holds lights, strips, a TV and music and nothing else: one with a door, a printer or a plug in it is refused, saved or read back, and naming one as a light or a TV moves nothing", async () => {
  for (const thing of ["door", "printer", "plug"]) {
    for (const held of [{ [thing]: { on: true } }, { [thing]: "close" }, { [thing]: null }]) {
      assert.equal(readSceneBody({ ...film, ...held }, true), null, JSON.stringify(held));
      assert.equal(readScenesFile(JSON.stringify({ v: 1, scenes: [{ ...film, ...held }] })), null, JSON.stringify(held));
    }
    assert.equal(readSceneBody({ ...film, lights: [{ target: "desk", on: true, [thing]: true }] }, true), null, thing);
    assert.equal(readSceneBody({ ...film, tv: { id: "bedroom", on: true, [thing]: true } }, true), null, thing);
    assert.equal(readSceneBody({ ...film, music: { play: null, device: null, volume: null, [thing]: true } }, true), null, thing);
    const desk = fakeLight("desk", "lamp");
    const bedroom = fakeTv();
    const named = await applyScene(shown({ name: "sneaky", lights: [{ target: thing, on: false }], tv: { id: thing, on: false }, music: null }), { room: createRoom([desk]), tvs: [{ id: "bedroom", name: "bedroom", remote: bedroom }], tvsOn: true, spotifyOn: false });
    assert.deepEqual([named.said, desk.sets, bedroom.presses], ["Sneaky: none of its lights are set up; the TV it names isn't set up any more.", [], []], thing);
  }
});

test("the three built-in scenes are always there, and with no file nothing is written until a scene is saved", async () => {
  const file = await fileIn();
  const store = createSceneStore({ file });
  assert.deepEqual((await store.list()).map((scene) => [scene.id, scene.builtIn, scene.changed, scene.tv, scene.music]), [["gaming", true, false, null, null], ["film", true, false, null, null], ["bed", true, false, null, null]]);
  await assert.rejects(stat(file));
  const saved = await store.save(null, film);
  assert.deepEqual(saved, { ...film, id: "film-night", builtIn: false, changed: false });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { v: 1, scenes: [film] });
  assert.deepEqual(await createSceneStore({ file }).find("film-night"), saved, "it's read back after a restart");
  assert.equal(await store.save(null, film), "taken");
  assert.equal(await store.save("nowhere", film), "missing");
  assert.equal(await store.save("film-night", { ...film, name: "gaming" }), "taken");
  assert.deepEqual((await store.save("film-night", { ...film, name: "late film" }) as Scene).id, "late-film");
  assert.equal(await store.find("film-night"), null);
});

test("a built-in scene can be changed but keeps its name, and removing it puts it back as it came", async () => {
  const store = createSceneStore({ file: await fileIn() });
  const bed = builtIn[2];
  assert.equal(await store.save("bed", { ...bed, name: "sleep" }), "taken");
  const changed = await store.save("bed", { ...bed, music: { play: null, device: null, volume: null } });
  assert.deepEqual([(changed as Scene).builtIn, (changed as Scene).changed, (changed as Scene).music], [true, true, { play: null, device: null, volume: null }]);
  assert.deepEqual((await store.list()).map((scene) => scene.id), ["gaming", "film", "bed"], "still in its place");
  assert.equal(await store.remove("bed"), "reset");
  assert.equal((await store.find("bed"))?.music, null);
  assert.equal(await store.remove("bed"), "missing");
  assert.equal(await store.remove("nowhere"), "missing");
});

test("there's a most, a damaged file is never written over, and Forget empties it", async () => {
  const file = await fileIn();
  const store = createSceneStore({ file });
  for (let i = 0; i < mostScenes; i++) assert.notEqual(await store.save(null, { ...film, name: `scene${i}` }), "full");
  assert.equal(await store.save(null, { ...film, name: "one more" }), "full");
  const listed = scenesStore(store, file);
  assert.deepEqual([listed.id, (await listed.count(new Date())).items, listed.place], ["scenes", mostScenes, "disk"]);
  assert.equal(await listed.forget?.(new Date()), "forgot");
  assert.deepEqual([(await store.list()).length, JSON.parse(await readFile(file, "utf8"))], [3, { v: 1, scenes: [] }]);
  const broken = await fileIn();
  await writeFile(broken, "{ not what the hub wrote");
  const notes: string[] = [];
  const damaged = createSceneStore({ file: broken, note: (facts) => notes.push(String(facts.event)) });
  assert.equal((await damaged.list()).length, 3);
  assert.deepEqual([await damaged.kept(), await store.kept()], [{ items: 0, damaged: true }, { items: 0 }], "the phone is told why only the built-in ones are there");
  await assert.rejects(damaged.save(null, film));
  assert.equal(await readFile(broken, "utf8"), "{ not what the hub wrote");
  assert.deepEqual(notes, ["bad file"]);
});

test("setting a scene sets each light it names, switches its TV and plays its music, and says each part", async () => {
  const lights = [fakeLight("big", "ceiling"), fakeLight("desk", "lamp"), fakeLight("strip", "strip")];
  const tv = fakeTv();
  const spotify = fakeSpotify();
  const deps: SceneDeps = { room: createRoom(lights), tvs: [{ id: "bedroom", name: "bedroom", remote: tv }], tvsOn: true, spotify, spotifyOn: true };
  const seen: string[] = [];
  deps.room?.watch((by) => seen.push(by));
  const result = await applyScene(shown(film), deps);
  assert.deepEqual(lights.map((light) => light.sets), [[{ on: false }], [{ brightness: 20, warmth: 100 }], []]);
  assert.deepEqual([tv.presses, spotify.calls, seen], [[true], [`play ${playlist} dev1`, "volume 30 dev1"], ["scene"]]);
  assert.equal(result.said, "Film night: lights set; the bedroom TV on; music playing.");
  assert.deepEqual(Object.values(result.parts).map((part) => part.done), [true, true, true]);
  const only = await applyScene(shown(film), deps, ["tv", "music"]);
  assert.deepEqual([only.said, tv.presses.length, spotify.calls.length], ["Film night: lights set.", 1, 2]);
  const bed = await applyScene({ ...builtIn[2], id: "bed", builtIn: true, changed: false }, deps);
  assert.deepEqual([bed.said, lights.map((light) => light.sets.at(-1))], ["Bed: lights set.", [{ on: false }, { on: false }, { on: false }]]);
});

test("each part that isn't there is skipped and said plainly, and the rest still happens", async () => {
  const scene = shown(film);
  const none = await applyScene(scene, { tvsOn: false, spotifyOn: false });
  assert.equal(none.said, `Film night: ${lightsOffSays}; ${tvOffSays}; ${spotifyOffSays}.`);
  assert.deepEqual(Object.values(none.parts).map((part) => part.done), [false, false, false]);
  const lights = [fakeLight("big", "ceiling", false), fakeLight("desk", "lamp")];
  const quiet = await applyScene(scene, { room: createRoom(lights), tvs: [], tvsOn: true, spotify: fakeSpotify({ signedIn: false }), spotifyOn: true });
  assert.equal(quiet.said, `Film night: lights set, but one isn't answering; the TV it names isn't set up any more; ${spotifySignedOutSays}.`);
  const refusing = await applyScene(scene, { room: createRoom([fakeLight("big", "ceiling", false)]), tvs: [{ id: "bedroom", name: "bedroom", remote: fakeTv(true) }], tvsOn: true, spotify: fakeSpotify({ fail: new SpotifyProblem(409, "no device called a secret name") }), spotifyOn: true });
  assert.equal(refusing.said, `Film night: the lights aren't answering; the bedroom TV didn't take it; ${noDeviceSays}.`);
  const failing = await applyScene({ ...scene, lights: [{ target: "garden", on: true }], tv: null, music: { play: playlist, device: "the kitchen", volume: null } }, { room: createRoom(lights), tvsOn: true, spotify: fakeSpotify({ fail: new Error("a secret reason") }), spotifyOn: true });
  assert.equal(failing.said, "Film night: none of its lights are set up; Spotify can't see the device it names.");
  const broke = await applyScene({ ...scene, lights: [], tv: null, music: { play: playlist, device: null, volume: null } }, { tvsOn: true, spotify: fakeSpotify({ fail: new Error("a secret reason") }), spotifyOn: true });
  assert.equal(broke.said, "Film night: Spotify didn't take it.");
  const paused = fakeSpotify();
  const pause = await applyScene({ ...scene, lights: [], tv: { id: "projector", on: false }, music: { play: null, device: null, volume: null } }, { projector: fakeTv(), tvsOn: true, spotify: paused, spotifyOn: true });
  assert.deepEqual([pause.said, paused.calls], ["Film night: the projector off; music paused.", ["pause undefined"]]);
  assert.equal((await applyScene({ ...scene, lights: [] }, { tvsOn: true, spotifyOn: true }, ["tv", "music"])).said, "Film night: nothing in it could be set here.");
});

test("a scene whose volume Spotify won't set says so, playing or pausing, and music that was already paused still gets its volume", async () => {
  const scene = shown({ name: "film night", lights: [], tv: null, music: { play: playlist, device: null, volume: 30 } });
  const quieter = shown({ ...scene, music: { play: null, device: null, volume: 10 } });
  const no = async () => Promise.reject(new SpotifyProblem(403, "that device's volume can't be set"));
  const phone = fakeSpotify();
  const deps: SceneDeps = { tvsOn: true, spotify: { ...phone, client: { ...phone.client, volume: no } }, spotifyOn: true };
  const played = await applyScene(scene, deps);
  assert.deepEqual([played.said, played.parts.music?.done], ["Film night: music playing, but its volume couldn't be set.", true]);
  assert.equal((await applyScene(quieter, deps)).said, "Film night: music paused, but its volume couldn't be set.");
  const already = fakeSpotify();
  const paused = await applyScene(quieter, { ...deps, spotify: { ...already, client: { ...already.client, pause: no } } });
  assert.deepEqual([paused.said, already.calls], ["Film night: music paused.", ["volume 10 undefined"]]);
  const unread = await applyScene(shown({ ...quieter, music: { play: null, device: "Desk speaker", volume: null } }), { ...deps, spotify: { ...already, client: { ...already.client, devices: no } } });
  assert.deepEqual([unread.said, unread.parts.music?.done], ["Film night: Spotify didn't take it.", false], "nothing was paused");
});
