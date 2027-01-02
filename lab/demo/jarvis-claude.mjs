import { answer, tries } from "./jarvis-answers.mjs";
import { Date } from "./jarvis-node.mjs";
import { london, whenIn } from "./jarvis-when.mjs";

export const noClaude = "There's no Claude in this demo";
const chatStarts = "You are Jarvis, Phil's assistant on his home server.";
const whenStarts = "You turn what someone said about when something will happen";

const event = (data) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
const nothing = { input_tokens: 0, output_tokens: 0 };

function streamed(block, deltas, stop) {
  const text = [
    event({ type: "message_start", message: { id: "msg_demo", type: "message", role: "assistant", model: "demo", content: [], stop_reason: null, usage: nothing } }),
    event({ type: "content_block_start", index: 0, content_block: block }),
    ...deltas.map((delta) => event({ type: "content_block_delta", index: 0, delta })),
    event({ type: "content_block_stop", index: 0 }),
    event({ type: "message_delta", delta: { stop_reason: stop }, usage: nothing }),
    event({ type: "message_stop" }),
  ].join("");
  return new Response(text, { headers: { "content-type": "text/event-stream" } });
}
const says = (text) => streamed({ type: "text", text: "" }, (text.match(/\S+\s*|\s+/g) ?? []).map((piece) => ({ type: "text_delta", text: piece })), "end_turn");
const uses = (call, id) => streamed({ type: "tool_use", id, name: call.name, input: {} }, [{ type: "input_json_delta", partial_json: JSON.stringify(call.input) }], "tool_use");
const refuses = () => Response.json({ type: "error", error: { type: "invalid_request_error", message: noClaude } }, { status: 400 });

export function wordsOf(question) {
  const text = question.replace(/^\[From your own code: [^\n]*\]\n\n/, "");
  return /^Phil asks: "([^"]*)"/.exec(text)?.[1] ?? text.split("\n\n")[0].trim();
}

function when(body) {
  const said = /They said: (.*)$/s.exec(String(body.messages.at(-1).content))?.[1] ?? "";
  const at = whenIn(said, new Date());
  const shown = at === null ? null : london(at);
  return Response.json({ id: "msg_demo", type: "message", role: "assistant", model: "demo", content: [{ type: "text", text: shown === null ? "unknown" : `${shown.day} ${shown.time}` }], stop_reason: "end_turn", usage: nothing });
}

const resultOf = (message) => {
  const [block] = message.content;
  return { text: String(block.content), isError: block.is_error === true };
};

export async function claudeStandIn(request, _signal, { maker = null } = {}) {
  const body = await request.json();
  const system = String(body.system ?? "");
  if (system.startsWith(whenStarts)) return when(body);
  if (body.stream !== true || !system.startsWith(chatStarts)) return refuses();
  const from = body.messages.findLastIndex((message) => message.role === "user" && typeof message.content === "string");
  const asked = body.messages[from].content;
  const turn = body.messages.slice(0, from).filter((message) => message.role === "user" && typeof message.content === "string").length;
  const has = new Set((body.tools ?? []).map((tool) => tool.name));
  const thinking = answer({ asked, raw: wordsOf(asked), system, now: new Date(), tries: tries[turn % tries.length], maker });
  let next = thinking.next();
  let round = 0;
  for (const message of body.messages.slice(from + 1)) {
    if (message.role !== "user" || next.done) continue;
    while (!next.done && !has.has(next.value.name)) next = thinking.next({ text: "That tool is switched off", isError: true });
    if (next.done) break;
    next = thinking.next(resultOf(message));
    round += 1;
  }
  while (!next.done && !has.has(next.value.name)) next = thinking.next({ text: "That tool is switched off", isError: true });
  return next.done ? says(next.value) : uses(next.value, `toolu_demo_${turn}_${round}`);
}
