export const firstLookMs = 3_000;

export async function lookFor(look: Promise<void>, ms: number, failed: () => void): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  await Promise.race([look.catch(failed), late]);
  clearTimeout(timer);
}
