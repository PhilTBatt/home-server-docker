export function keepAwake(): () => void {
  let lamp: { release: () => Promise<void> } | null = null;
  let wanted = true;
  const ask = () => {
    if (document.hidden || !wanted) return;
    void navigator.wakeLock?.request("screen").then(
      (got) => {
        if (!wanted) return void got.release();
        lamp = got;
      },
      () => undefined,
    );
  };
  ask();
  document.addEventListener("visibilitychange", ask);
  return () => {
    wanted = false;
    document.removeEventListener("visibilitychange", ask);
    void lamp?.release().catch(() => undefined);
  };
}
