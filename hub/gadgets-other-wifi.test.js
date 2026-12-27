// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { setupAsk, setupName } from "./gadgets-pico.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

const home = { name: "made-up wifi", password: "made up words", address: "192.168.50.2" };
const away = { name: "made-up hotspot", password: "other made up words" };
const kinds = {
  kinds: [{ id: "controller", name: "Controller", parts: ["screen"] }, { id: "handheld", name: "Handheld", parts: [] }],
  parts: [{ id: "screen", name: "Screen", kinds: ["controller"] }],
  options: [],
  rootThere: true,
};
const at = "2026-12-14T08:05:00.000Z";
const gadget = (/** @type {string} */ kind, /** @type {string[]} */ parts) => ({ id: `${kind}-1`, name: `My ${kind}`, kind, parts, addedAt: "2026-12-13T19:00:00.000Z", tokenAt: "2026-12-13T19:10:00.000Z", heardAt: at, from: null, seen: [], changed: [], defaults: {}, inMenu: {}, names: [], buttons: {}, labels: {}, version: "2d277845a096" });
const reply = { id: "controller-1", name: setupName, text: "import machine\n", version: "2d277845a096" };

/** @param {any} one */
async function opened(one) {
  const all = /** @type {any} */ (pageReplies());
  const page = await openPage({ features: { sensors: true }, replies: { ...all, "/api/gadgets": { ...all["/api/gadgets"], gadgets: [one] }, "/api/gadgets/pico": kinds, [`POST /api/gadgets/${one.id}/setup`]: { ...reply, id: one.id } } });
  await page.open("gadgets");
  await page.click(page.byId("gadgets-list").querySelectorAll("button").find((/** @type {any} */ button) => button.textContent === "Set it up again"));
  return page;
}

/** @param {any} page @param {Record<string, string>} given */
function type(page, given) {
  for (const [id, value] of Object.entries(given)) page.byId(`gadgets-${id}`).value = value;
}

/** @param {any} page */
async function send(page) {
  page.byId("gadgets-setup-form").requestSubmit();
  await page.settle();
}

const sent = (/** @type {any} */ page) => page.asks.filter((/** @type {any} */ one) => one.method === "POST").map((/** @type {any} */ one) => one.body);
const asHome = { "wifi-name": home.name, "wifi-password": home.password, address: home.address };

test("a hotspot is taken with the Wi-Fi at home or left out, and what's wrong with it is said in plain words", () => {
  const plain = { wifiName: home.name, wifiPassword: home.password, address: home.address };
  assert.deepEqual(setupAsk(home.name, home.password, home.address, "", ""), plain);
  assert.deepEqual(setupAsk(home.name, home.password, home.address, away.name, away.password), { ...plain, otherWifiName: away.name, otherWifiPassword: away.password });
  assert.deepEqual(setupAsk(home.name, home.password, home.address, away.name, ""), { ...plain, otherWifiName: away.name, otherWifiPassword: "" });
  for (const [name, password, words] of [["", "12345678", /^Type the hotspot's name too/], [" ", "12345678", /^Type the hotspot's name too/], [home.name, "12345678", /same name/], ["n".repeat(33), "12345678", /up to 32/], ["\u00e9".repeat(17), "12345678", /up to 32/], ["a\u202eb", "12345678", /nothing hidden/], ["x", "short", /at least 8/], ["x", "p".repeat(64), /up to 63/]]) assert.match(String(setupAsk(home.name, home.password, home.address, /** @type {string} */ (name), /** @type {string} */ (password))), /** @type {RegExp} */ (words));
});

test("the set-up form has the second Wi-Fi folded away, sends it only when it's filled in, hides its password with the first and forgets both", async () => {
  const page = await opened(gadget("controller", ["screen"]));
  const box = page.byId("gadgets-other");
  assert.deepEqual([box.tagName, box.open, box.hidden, box.querySelector("summary").textContent], ["DETAILS", false, false, "A second Wi-Fi, for away from home"]);
  for (const id of ["gadgets-other-name", "gadgets-other-password"]) {
    const input = page.byId(id);
    assert.equal(box.querySelectorAll("label").filter((/** @type {any} */ one) => one.htmlFor === id).length, 1, `${id} has a label`);
    assert.deepEqual([input.autocomplete, input.getAttribute("autocapitalize")], ["off", "none"]);
  }
  const masked = () => ["gadgets-wifi-password", "gadgets-other-password"].map((id) => page.byId(id).classList.contains("gp-masked"));
  assert.deepEqual(masked(), [true, true]);
  await page.click("gadgets-wifi-show");
  assert.deepEqual(masked(), [false, false], "one button shows both");
  type(page, { ...asHome, "other-password": away.password });
  await send(page);
  assert.deepEqual([page.text("gadgets-setup-status"), sent(page)], ["Type the hotspot's name too, or clear its password.", []]);
  page.view.confirms = false;
  type(page, { ...asHome, "other-name": away.name, "other-password": "" });
  await send(page);
  assert.deepEqual([page.view.confirmed, sent(page)], [["No password for the hotspot? Leave it empty only if it really has none."], []]);
  type(page, { "other-password": away.password });
  await send(page);
  assert.deepEqual(sent(page), [{ wifiName: home.name, wifiPassword: home.password, address: home.address, otherWifiName: away.name, otherWifiPassword: away.password }]);
  assert.deepEqual([["wifi-name", "wifi-password", "address", "other-name", "other-password"].map((id) => page.byId(`gadgets-${id}`).value).join(""), ...masked()], ["", true, true], "nothing he typed is left");
  assert.equal(page.page.documentElement.textContent.includes(away.password), false);
});

test("left empty it isn't sent, so a gadget that stays at home is set up as it always was, and a kind with no program of the hub's isn't offered it", async () => {
  const page = await opened(gadget("controller", ["screen"]));
  type(page, asHome);
  await send(page);
  assert.deepEqual(sent(page), [{ wifiName: home.name, wifiPassword: home.password, address: home.address }]);
  const other = await opened(gadget("handheld", []));
  assert.equal(other.byId("gadgets-other").hidden, true);
});
