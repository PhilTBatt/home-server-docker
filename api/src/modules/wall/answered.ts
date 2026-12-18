export const answeredKeptMs = 3 * 60 * 60_000;
export const answeredBodyLimit = 128;
export const mostAnswered = 1_000_000;
export const answeredShape = 'Send {"answered": 412} and nothing else: how many questions he answered in the last 30 days, as a whole number';

export type Answered = { tell(body: unknown, at: number): { answered: number } | { refused: string }; view(at: number): number | null };

export function createAnswered(keptMs = answeredKeptMs): Answered {
  let kept: { answered: number; at: number } | null = null;
  return {
    tell(body, at) {
      if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 1) return { refused: answeredShape };
      const { answered } = body as Record<string, unknown>;
      if (typeof answered !== "number" || !Number.isSafeInteger(answered) || answered < 0 || answered > mostAnswered) return { refused: answeredShape };
      kept = { answered, at };
      return { answered };
    },
    view: (at) => (kept === null || at < kept.at || at - kept.at > keptMs ? null : kept.answered),
  };
}
