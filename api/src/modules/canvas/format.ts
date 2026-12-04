export const formatVersion = 1;
export const kinds = ["card", "page"] as const;
export const senders = ["jarvis", "claude-code"] as const;
export const screens = ["wall", "phone"] as const;
export const partTypes = ["heading", "text", "note", "number", "list", "table", "chart", "timer", "checklist", "quiz", "buttons", "steps", "image"] as const;
export const answeringParts = ["checklist", "quiz", "buttons", "steps"] as const;
export const pageTypes = ["explainer", "lesson", "toy"] as const;
export const pageMessages = ["answered", "done", "next"] as const;
export const imageTypes = ["image/png", "image/jpeg"] as const;

export type Kind = (typeof kinds)[number];
export type Sender = (typeof senders)[number];
export type Screen = (typeof screens)[number];
export type PartType = (typeof partTypes)[number];
export type PageType = (typeof pageTypes)[number];
export type PageMessage = (typeof pageMessages)[number];

export const limits = {
  idLength: 40,
  titleLength: 60,
  leastSeconds: 5,
  mostSeconds: 600,
  mostParts: 6,
  mostBeside: 3,
  mostImages: 2,
  mostLines: 14,
  lineChars: 60,
  besideLineChars: 28,
  imageBytes: 1_500_000,
  imageSide: 2400,
  pageBytes: 204_800,
  leastPageChars: 100,
  bodyBytes: 4_400_000,
  biggestNumber: 1e15,
  mostSources: 8,
  mostValueLength: 16,
} as const;

const banned = "(?:<[A-Za-z/!?]|&[A-Za-z#][A-Za-z0-9]*;|://|\\]\\(|\\*\\*|```|\\p{M}{3,})";
const hidden =
  "\\u0000-\\u0009\\u000B-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u0600-\\u0605\\u061C\\u06DD\\u070F\\u0890-\\u0891\\u08E2\\u115F\\u1160\\u17B4-\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u206F\\u2800\\u3164\\uD800-\\uDFFF\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\uFFF0-\\uFFFB\\u{110BD}\\u{110CD}\\u{13430}-\\u{1343F}\\u{1BCA0}-\\u{1BCA3}\\u{1D173}-\\u{1D17A}\\u{E0000}-\\u{E0FFF}";

export const linePattern = `^(?=[\\s\\S]*\\S)(?![\\s\\S]*${banned})[^\\u000A${hidden}]*$`;
export const paraPattern = `^(?=[\\s\\S]*\\S)(?![\\s\\S]*${banned})[^${hidden}]*$`;
export const cellPattern = `^(?![\\s\\S]*${banned})[^\\u000A${hidden}]*$`;
export const idPattern = "^[a-z0-9-]{1,40}$";
export const slugPattern = "^[a-z0-9-]{1,20}$";
export const timePattern = "^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d(?::\\d\\d(?:\\.\\d{1,3})?)?(?:Z|[+-]\\d\\d:\\d\\d)$";
export const base64Pattern = "^[A-Za-z0-9+/]+={0,2}$";
export const sourceUrlPattern = "^https://[^\\s<>\"'\\\\`]+$";

type Schema = Record<string, unknown>;

const line = (most: number): Schema => ({ type: "string", minLength: 1, maxLength: most, pattern: linePattern });
const para = (most: number): Schema => ({ type: "string", minLength: 1, maxLength: most, pattern: paraPattern });
const cell = (most: number): Schema => ({ type: "string", minLength: 0, maxLength: most, pattern: cellPattern });
const slug: Schema = { type: "string", pattern: slugPattern };
const num: Schema = { type: "number", minimum: -limits.biggestNumber, maximum: limits.biggestNumber };
const more: Schema = { type: "integer", minimum: 1, maximum: 999 };
const list = (least: number, most: number, items: Schema, unique = false): Schema => ({ type: "array", minItems: least, maxItems: most, items, ...(unique ? { uniqueItems: true } : {}) });
const shape = (required: string[], properties: Record<string, Schema>): Schema => ({ type: "object", additionalProperties: false, required, properties });

const numberFields = {
  value: num,
  label: line(40),
  unit: line(12),
  trend: { enum: ["up", "down", "flat"] },
  change: num,
  changeLabel: line(40),
  good: { enum: ["up", "down"] },
  note: para(120),
};

const chartFields = {
  chart: { enum: ["line", "bar"] },
  labels: list(1, 24, line(16)),
  series: list(1, 3, shape(["name", "values"], { name: line(24), values: list(1, 24, { type: ["number", "null"], minimum: -limits.biggestNumber, maximum: limits.biggestNumber }) })),
  unit: line(12),
  note: para(120),
};

const imageFields = {
  mime: { enum: [...imageTypes] },
  data: { type: "string", minLength: 16, maxLength: Math.ceil(limits.imageBytes / 3) * 4, pattern: base64Pattern },
  alt: line(200),
  caption: line(120),
  credit: line(60),
};

function stepsFields(pictures: boolean): { required: string[]; properties: Record<string, Schema> } {
  return {
    required: ["steps"],
    properties: {
      steps: list(
        2,
        12,
        shape(["heading", "text"], {
          heading: line(60),
          text: para(400),
          list: list(1, 5, line(60)),
          number: shape(["value", "label"], numberFields),
          chart: shape(["chart", "labels", "series"], chartFields),
          ...(pictures ? { image: shape(["mime", "data", "alt", "caption"], imageFields) } : {}),
        }),
      ),
    },
  };
}

const partFields: Record<Exclude<PartType, "steps">, { required: string[]; properties: Record<string, Schema> }> = {
  heading: { required: ["text"], properties: { text: line(60) } },
  text: { required: ["text"], properties: { text: para(600) } },
  note: { required: ["text"], properties: { text: para(160) } },
  number: { required: ["value", "label"], properties: numberFields },
  list: { required: ["items"], properties: { items: list(1, 8, line(80)), ordered: { type: "boolean" }, more } },
  table: { required: ["columns", "rows"], properties: { columns: list(1, 4, line(24)), rows: list(1, 8, list(1, 4, cell(40))), more } },
  chart: { required: ["chart", "labels", "series"], properties: chartFields },
  timer: { required: ["label"], properties: { label: line(60), until: { type: "string", pattern: timePattern }, durationSeconds: { type: "integer", minimum: limits.leastSeconds, maximum: limits.mostSeconds }, doneText: line(40) } },
  checklist: { required: ["items"], properties: { items: list(1, 10, shape(["id", "text", "done"], { id: slug, text: line(80), done: { type: "boolean" } })), more } },
  quiz: {
    required: ["questions"],
    properties: {
      questions: list(
        1,
        5,
        shape(["id", "question", "options", "correct", "explain"], {
          id: slug,
          question: para(160),
          options: list(2, 4, shape(["text"], { text: line(60), feedback: para(160) })),
          correct: { type: "integer", minimum: 0, maximum: 3 },
          explain: para(200),
        }),
      ),
    },
  },
  buttons: { required: ["prompt", "buttons"], properties: { prompt: para(200), buttons: list(1, 4, shape(["id", "label"], { id: slug, label: line(24) })) } },
  image: { required: ["mime", "data", "alt", "caption"], properties: imageFields },
};

const timerChoice: Schema = { oneOf: [{ type: "object", required: ["until"], not: { type: "object", required: ["durationSeconds"] } }, { type: "object", required: ["durationSeconds"], not: { type: "object", required: ["until"] } }] };

export function partSchemaFor(types: readonly PartType[] = partTypes): Schema {
  return {
    type: "object",
    required: ["type"],
    properties: { type: { enum: [...types] } },
    allOf: types.map((type) => {
      const fields = type === "steps" ? stepsFields(types.includes("image")) : partFields[type];
      return {
      if: { type: "object", required: ["type"], properties: { type: { const: type } } },
      then: {
        ...shape(["type", ...fields.required], { type: { const: type }, ...fields.properties }),
        ...(type === "timer" ? timerChoice : {}),
      },
      };
    }),
  };
}

export function cardSchemaFor(types: readonly PartType[] = partTypes): Schema {
  const part = partSchemaFor(types);
  return shape(["parts"], { parts: list(1, limits.mostParts, part), beside: list(1, limits.mostBeside, part) });
}

export const pageBodySchema: Schema = shape(["type", "summary", "messages", "html"], {
  type: { enum: [...pageTypes] },
  summary: line(140),
  messages: list(0, 3, { enum: [...pageMessages] }, true),
  steps: { type: "integer", minimum: 1, maximum: 20 },
  sources: list(1, limits.mostSources, shape(["title", "url"], { title: line(200), url: { type: "string", minLength: 9, maxLength: 300, pattern: sourceUrlPattern } })),
  html: { type: "string", minLength: limits.leastPageChars, maxLength: limits.pageBytes },
});

export function envelopeSchemaFor(options: { kinds?: readonly Kind[]; parts?: readonly PartType[] } = {}): Schema {
  const allowed = options.kinds ?? kinds;
  return {
    ...shape(["version", "kind", "id", "title", "from", "showOn", "seconds", "private", "body"], {
      version: { const: formatVersion },
      kind: { enum: [...allowed] },
      id: { type: "string", pattern: idPattern },
      title: line(limits.titleLength),
      from: { enum: [...senders] },
      showOn: list(1, 2, { enum: [...screens] }, true),
      seconds: { type: "integer", minimum: limits.leastSeconds, maximum: limits.mostSeconds },
      private: { type: "boolean" },
      body: { type: "object" },
    }),
    allOf: [
      ...(allowed.includes("card") ? [{ if: { type: "object", required: ["kind"], properties: { kind: { const: "card" } } }, then: { properties: { body: cardSchemaFor(options.parts) } } }] : []),
      ...(allowed.includes("page") ? [{ if: { type: "object", required: ["kind"], properties: { kind: { const: "page" } } }, then: { properties: { body: pageBodySchema } } }] : []),
    ],
  };
}

export const answerSchema: Schema = shape(["id", "answer"], {
  id: { type: "string", pattern: idPattern },
  answer: {
    type: "object",
    required: ["type"],
    properties: { type: { enum: [...answeringParts, "page"] } },
    allOf: [
      { if: { type: "object", required: ["type"], properties: { type: { const: "checklist" } } }, then: shape(["type", "item", "done"], { type: { const: "checklist" }, item: slug, done: { type: "boolean" } }) },
      { if: { type: "object", required: ["type"], properties: { type: { const: "quiz" } } }, then: shape(["type", "question", "choice", "right"], { type: { const: "quiz" }, question: slug, choice: { type: "integer", minimum: 0, maximum: 3 }, right: { type: "boolean" } }) },
      { if: { type: "object", required: ["type"], properties: { type: { const: "buttons" } } }, then: shape(["type", "button"], { type: { const: "buttons" }, button: slug }) },
      { if: { type: "object", required: ["type"], properties: { type: { const: "steps" } } }, then: shape(["type", "step", "finished"], { type: { const: "steps" }, step: { type: "integer", minimum: 0, maximum: 11 }, finished: { type: "boolean" } }) },
      {
        if: { type: "object", required: ["type"], properties: { type: { const: "page" } } },
        then: shape(["type", "message"], {
          type: { const: "page" },
          message: { enum: [...pageMessages] },
          value: { anyOf: [{ type: "string", maxLength: limits.mostValueLength, pattern: "^[A-Za-z0-9 .,:%+_-]*$" }, { type: "number" }, { type: "boolean" }] },
        }),
      },
    ],
  },
});

export { strictValidation } from "../../validation.js";
