import { mostAnswerMail, mostDetailBatch, mostSortBatch, type EmailWorkKind } from "./types.js";

export const charsPerToken = 3.5;
export const usdPerInputToken = 0.1 / 1_000_000;
export const usdPerOutputToken = 0.5 / 1_000_000;
export const triesAllowedFor = 2;
export const askShapes: Readonly<Record<EmailWorkKind, { batch: number; rulesChars: number; mailChars: number; answerTokens: number; answerTokensEach: number }>> = {
  sort: { batch: mostSortBatch, rulesChars: 4_200, mailChars: 1_100, answerTokens: 100, answerTokensEach: 50 },
  detail: { batch: mostDetailBatch, rulesChars: 5_200, mailChars: 5_000, answerTokens: 100, answerTokensEach: 160 },
  search: { batch: 1, rulesChars: 1_600, mailChars: 0, answerTokens: 200, answerTokensEach: 0 },
  answer: { batch: mostAnswerMail, rulesChars: 3_300, mailChars: 5_000, answerTokens: 250, answerTokensEach: 0 },
  reply: { batch: 1, rulesChars: 3_500, mailChars: 5_000, answerTokens: 1_200, answerTokensEach: 0 },
  pull: { batch: 1, rulesChars: 3_200, mailChars: 5_000, answerTokens: 900, answerTokensEach: 0 },
};

export function costOf(kind: EmailWorkKind, emails: number): number {
  const shape = askShapes[kind];
  const mail = Math.max(0, Math.ceil(emails));
  const asks = Math.ceil(mail / shape.batch);
  const input = (asks * shape.rulesChars + mail * shape.mailChars) / charsPerToken;
  const output = asks * shape.answerTokens + mail * shape.answerTokensEach;
  return triesAllowedFor * (input * usdPerInputToken + output * usdPerOutputToken);
}
