// @ts-check

export const mostWritten = 1000;

/**
 * @param {string} text
 * @returns {boolean | null}
 */
export function yesOrNo(text) {
  const word = /^(yes|no)[.!]?$/i.exec(text.trim())?.[1].toLowerCase();
  return word === undefined ? null : word === "yes";
}

/**
 * @param {{ form: HTMLElement, text: HTMLTextAreaElement, button: HTMLButtonElement, asking: () => boolean, answer: (yes: boolean) => void, send: (text: string) => Promise<boolean> }} parts
 */
export function createTalkType(parts) {
  const { form, text, button } = parts;
  let sending = false;

  const words = () => text.value.trim();

  function draw() {
    button.disabled = sending || words() === "";
  }

  function forget() {
    text.value = "";
    draw();
  }

  async function go() {
    const said = words();
    if (sending || said === "") return;
    const yes = parts.asking() ? yesOrNo(said) : null;
    if (yes !== null) {
      forget();
      text.blur();
      parts.answer(yes);
      return;
    }
    sending = true;
    draw();
    const before = text.value;
    const went = await parts.send(said).catch(() => false);
    sending = false;
    if (went && text.value === before) {
      forget();
      text.blur();
    }
    draw();
  }

  text.maxLength = mostWritten;
  text.addEventListener("input", draw);
  text.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void go();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void go();
  });
  draw();

  return {
    /** @param {boolean} on */
    offer(on) {
      form.hidden = !on;
    },
    forget,
  };
}
