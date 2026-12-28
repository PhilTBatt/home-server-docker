import { useEffect, useLayoutEffect, useState } from "preact/hooks";

export type Port = { height: number; scale: number; offsetTop: number };

export const keysPx = 120;

export function roomAbove(port: Port, tall: number): number | null {
  return tall - port.height * port.scale > keysPx ? Math.round(port.height) : null;
}

export function useKeysRoom(studio: { readonly current: HTMLElement | null }): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const port = window.visualViewport;
    if (port === null || port === undefined) return;
    const fit = () => {
      const room = roomAbove(port, window.innerHeight);
      const element = studio.current;
      if (element !== null) element.style.height = room === null ? "" : `${room}px`;
      if (element !== null && room !== null && (port.offsetTop > 0 || window.scrollY > 0)) element.scrollIntoView({ block: "start" });
      setTyping(room !== null);
    };
    port.addEventListener("resize", fit);
    port.addEventListener("scroll", fit);
    return () => {
      port.removeEventListener("resize", fit);
      port.removeEventListener("scroll", fit);
    };
  }, []);
  useLayoutEffect(() => {
    const field = document.activeElement;
    if (!typing || studio.current === null || field === null || field === studio.current || !studio.current.contains(field)) return;
    if (field.getBoundingClientRect().height <= studio.current.getBoundingClientRect().height) field.scrollIntoView({ block: "center" });
  }, [typing]);
  return typing;
}
