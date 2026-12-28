import { useEffect, useRef, useState } from "preact/hooks";

export type Typed = Map<string, string>;

export function useTyped(typed: Typed | undefined, box: string, saved: string): [string, (text: string) => void] {
  const [text, setText] = useState(typed?.get(box) ?? saved);
  const last = useRef({ typed, box, saved });
  useEffect(() => {
    const was = last.current;
    if (was.typed === typed && was.box === box && was.saved === saved) return;
    if (was.typed === typed && was.box === box) typed?.delete(box);
    last.current = { typed, box, saved };
    setText(typed?.get(box) ?? saved);
  }, [typed, box, saved]);
  const put = (next: string): void => {
    setText(next);
    if (next === saved) typed?.delete(box);
    else typed?.set(box, next);
  };
  return [text, put];
}
