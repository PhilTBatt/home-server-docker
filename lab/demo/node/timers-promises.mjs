const wait = (start, stop) => (ms, value, options) => new Promise((done, refuse) => {
  if (options?.signal?.aborted) return void refuse(options.signal.reason);
  const left = () => {
    stop(timer);
    refuse(options.signal.reason);
  };
  const timer = start(() => {
    options?.signal?.removeEventListener("abort", left);
    done(value);
  }, ms);
  options?.signal?.addEventListener("abort", left, { once: true });
});
export const setTimeout = wait((run, ms) => globalThis.setTimeout(run, ms), (timer) => globalThis.clearTimeout(timer));
export const setImmediate = (value, options) => setTimeout(0, value, options);
export async function* setInterval(ms, value) {
  for (;;) yield await setTimeout(ms, value);
}
export const scheduler = { wait: (ms) => setTimeout(ms), yield: () => setTimeout(0) };
export default { setTimeout, setImmediate, setInterval, scheduler };
