export const answerSteps = [50, 100, 250, 500, 1000, 2000, 5000, 10000, 30000] as const;
export const mostAnswerRoutes = 1_500;

export type AnswerTime = { steps: number[]; most: number };
export type AnswerTimes = { took(route: string, ms: number): void; view(): { since: string; steps: readonly number[]; routes: Record<string, AnswerTime> } };

export function createAnswerTimes(since: Date): AnswerTimes {
  const routes = new Map<string, AnswerTime>();
  return {
    took(route, ms) {
      let one = routes.get(route);
      if (one === undefined) {
        if (routes.size >= mostAnswerRoutes) return;
        one = { steps: Array.from({ length: answerSteps.length + 1 }, () => 0), most: 0 };
        routes.set(route, one);
      }
      const at = answerSteps.findIndex((most) => ms <= most);
      const step = at === -1 ? answerSteps.length : at;
      one.steps[step] = (one.steps[step] ?? 0) + 1;
      one.most = Math.max(one.most, Math.round(ms));
    },
    view: () => ({ since: since.toISOString(), steps: answerSteps, routes: Object.fromEntries(routes) }),
  };
}

export function answerName(method: string, url: string, params: unknown, isPage: (id: string) => boolean): string {
  const page = (params as { page?: unknown } | null | undefined)?.page;
  return `${method} ${url.startsWith("/wall/look/") && typeof page === "string" && isPage(page) ? url.replace(":page", page) : url}`;
}
