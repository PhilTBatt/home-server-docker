import { cellPattern, idPattern, linePattern, paraPattern, slugPattern, timePattern } from "./format.js";

export type FormatError = { keyword: string; instancePath: string; schemaPath: string; params: Record<string, unknown> };

export const mostLines = 6;

const plainText = "no tags, entities, markdown, links or hidden characters";

const patternWords: Record<string, string> = {
  [linePattern]: `must be plain text on one line: ${plainText}, and no line breaks`,
  [paraPattern]: `must be plain text: ${plainText}`,
  [cellPattern]: `must be plain text on one line: ${plainText}, and no line breaks`,
  [idPattern]: "must be 1 to 40 lowercase letters, digits and dashes",
  [slugPattern]: "must be 1 to 20 lowercase letters, digits and dashes",
  [timePattern]: "must be a time with its zone, like 2027-01-15T20:00:00Z",
};

const typeWords: Record<string, string> = {
  number: "a number",
  integer: "a whole number",
  string: "text in quotes",
  boolean: "true or false, not in quotes",
  array: "a list",
  object: "an object",
  null: "null",
};

const skipped = new Set(["if", "then", "else", "allOf", "anyOf", "not"]);

export function pathOf(instancePath: string): string {
  const pieces = instancePath.split("/").slice(1).map((piece) => piece.replace(/~1/g, "/").replace(/~0/g, "~"));
  const inBody = pieces[0] === "body" && pieces.length > 1 ? pieces.slice(1) : pieces;
  return inBody.reduce((path, piece) => (/^\d+$/.test(piece) ? `${path}[${piece}]` : path === "" ? piece : `${path}.${piece}`), "");
}

function fieldName(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(value) ? value : null;
}

function listed(values: unknown): string {
  return Array.isArray(values) ? values.map((one) => String(one)).join(", ") : "";
}

function typesOf(value: unknown): string {
  const types = Array.isArray(value) ? value : [value];
  return types.map((one) => typeWords[String(one)] ?? String(one)).join(" or ");
}

export function errorLine(error: FormatError): string | null {
  if (skipped.has(error.keyword) || error.schemaPath.includes("/oneOf/")) return null;
  const path = pathOf(error.instancePath);
  const where = path === "" ? "the card" : path;
  const limit = Number(error.params.limit);
  switch (error.keyword) {
    case "required": {
      const name = fieldName(error.params.missingProperty);
      return name === null ? `${where} is missing a field the format needs` : `${where} is missing ${name}`;
    }
    case "additionalProperties": {
      const name = fieldName(error.params.additionalProperty);
      return name === null ? `${where} has a field the format doesn't have` : `${where} has a field the format doesn't have: ${name}`;
    }
    case "type":
      return `${where} must be ${typesOf(error.params.type)}`;
    case "enum":
      return `${where} must be one of: ${listed(error.params.allowedValues)}`;
    case "const":
      return `${where} must be ${String(error.params.allowedValue)}`;
    case "pattern":
      return `${where} ${patternWords[String(error.params.pattern)] ?? "isn't in the form the format asks for"}`;
    case "minLength":
      return limit <= 1 ? `${where} must not be empty` : `${where} must be at least ${limit} characters`;
    case "maxLength":
      return `${where} must be at most ${limit} characters`;
    case "minItems":
      return `${where} must have at least ${limit}`;
    case "maxItems":
      return `${where} must have at most ${limit}`;
    case "minimum":
      return `${where} must be at least ${limit}`;
    case "maximum":
      return `${where} must be at most ${limit}`;
    case "uniqueItems":
      return `${where} must not repeat a value`;
    case "oneOf":
      return `${where} needs exactly one of until or durationSeconds`;
    default:
      return `${where} doesn't fit the format`;
  }
}

export function errorLines(errors: readonly FormatError[] | undefined): string[] {
  const lines = (errors ?? []).map(errorLine).filter((line): line is string => line !== null);
  const unique = [...new Set(lines)];
  return unique.length === 0 ? ["the card doesn't fit the format"] : unique.slice(0, mostLines);
}
