export const tagButton = /^tag-[0-9a-f]{10}$/;
export const tagShown = 2;

export function isTagButton(button: string): boolean {
  return tagButton.test(button);
}

export function tagLabel(button: string): string | null {
  return isTagButton(button) ? `Tag ${button.slice(-tagShown)}` : null;
}

export function buttonLabels(names: readonly string[]): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const name of names) {
    const label = tagLabel(name);
    if (label !== null) labels[name] = label;
  }
  return labels;
}
