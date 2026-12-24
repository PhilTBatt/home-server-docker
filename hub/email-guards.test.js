// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { hiddenWords } from "./email-view.js";
import { away, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const good = pageReplies()["/api/email"];
const draft = { id: "d1", key: "a-m10", state: "ready", why: null, to: "office@hollinlettings.example", toNote: null, subject: "Re: Boiler visit", text: "Thursday's fine.", notes: [] };
const message = { key: "a-m10", from: "Hollin Lettings", address: "office@hollinlettings.example", domain: "hollinlettings.example", checked: "passed", to: "a", label: "Home", subject: "Boiler visit", at: away(0), inbox: true, secret: false, warn: null, readable: true, text: "Thursday or Friday?", cut: false, hiddenWords: 0, attachments: 0, pictures: 0, links: [], gmail: null, unsubscribe: "archive-only", replyTo: "office@hollinlettings.example", replyNote: null };
const on = { mail: true, calendar: true, modes: true, emailReader: true };

/** @param {Record<string, any>} replies */
const openEmail = (replies) => openPage({ features: on, hash: "#calendar/email", replies: { ...pageReplies(), "/api/email/message/a-m10": message, "/api/email/draft/d1": draft, ...replies } });
/** @param {any} box @param {string} words */
const button = (box, words) => {
  const found = [...box.querySelectorAll("button")].find((one) => one.textContent === words);
  if (found === undefined) throw new Error(`no ${words} in ${box.textContent.slice(0, 200)}`);
  return found;
};

test("the last screen before Send shows what the hub will send and to whom, not what the phone has", async () => {
  const held = { yes: "0123456789abcdef", account: "second@example.com", to: "desk@elsewhere.example", subject: "Re: The hub's subject", text: "The hub's own copy of the words." };
  const page = await openEmail({ "POST /api/email/draft/d1/ready": held, "POST /api/email/draft/d1/send": () => replied(200, { sent: true }) });
  await page.click(page.byId("email-drafts").querySelector("button"));
  page.byId("email-draft-words").value = "What he typed on the phone.";
  await page.click("email-draft-check");
  const last = `${page.text("email-final-heads")} ${page.text("email-final-words")}`;
  for (const words of [held.account, held.to, held.subject, held.text]) assert.ok(last.includes(words), `${words} in ${last}`);
  assert.doesNotMatch(last, /What he typed|hollinlettings|Boiler visit/);
});

test("the line that offers Undo, and the sender's name in it, goes the moment a guest comes or it's locked down", async () => {
  for (const [why, status] of /** @type {const} */ ([["guest", 409], ["locked", 423]])) {
    const page = await openEmail({ "POST /api/email/senders/s1/stop": { how: "asked", why: null, undo: "u9" } });
    page.byId("email-senders").open = true;
    await page.settle();
    const first = page.byId("email-senders-list").children[0];
    await page.click(button(first, "Stop these"));
    await page.click(button(first, "Yes, stop these"));
    assert.deepEqual([page.shown("undo-line"), page.text("undo-line")], [true, "Asked Book Club to stop. Undo"]);
    page.replies["/api/email"] = () => replied(status, { error: "not now" });
    page.replies[`POST /api/email/item/${good.important[0].key}/done`] = () => replied(status, { error: "not now" });
    await page.click(button(page.byId("email-list").children[0], "Done"));
    assert.deepEqual([page.shown("email-hidden"), page.text("email-hidden")], [true, hiddenWords[why]], why);
    assert.equal(page.shown("undo-line"), false, why);
    assert.doesNotMatch(page.text("undo-line"), /Book Club/, why);
  }
});
