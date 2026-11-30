import type { WrappedView } from "../wrapped/wrapped.js";

export type WrappedPage = ({ kind: "wrapped"; guest: false } & WrappedView) | { kind: "wrapped"; guest: true; year: number };

export function wrappedPage(view: WrappedView): WrappedPage {
  return { kind: "wrapped", guest: false, ...view };
}

export function guestWrappedPage(year: number): WrappedPage {
  return { kind: "wrapped", guest: true, year };
}
