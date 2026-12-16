// @ts-check

export const loginGoneText = "Your login has run out. Enter your token to log in again.";

/**
 * @param {string} address
 * @returns {boolean}
 */
export function saysLoginGone(address) {
  return address.startsWith("/api/") && !address.startsWith("/api/auth/") && address.split("?")[0] !== "/api/health";
}

/**
 * @param {{ fetch: typeof fetch }} scope
 * @param {() => void} gone
 */
export function watchLogin(scope, gone) {
  const ask = scope.fetch.bind(scope);
  scope.fetch = async (input, init) => {
    const response = await ask(input, init);
    if (response.status === 401 && typeof input === "string" && saysLoginGone(input)) gone();
    return response;
  };
}
