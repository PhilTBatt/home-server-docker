// @ts-check
const answerKey = "hub-spotify-answer";
const listen = "/#media/listen";

/**
 * @param {string} search
 * @returns {boolean}
 */
function left(search) {
  if (!new URLSearchParams(search).has("state")) return true;
  try {
    window.sessionStorage.setItem(answerKey, search);
    return window.sessionStorage.getItem(answerKey) === search;
  } catch {
    return false;
  }
}

if (left(window.location.search)) {
  window.location.replace(listen);
} else {
  const message = document.getElementById("spotify-message");
  if (message !== null) message.textContent = "This browser wouldn't pass Spotify's answer on. Copy this page's whole address, open Listen, tap Finish signing in, and paste it under Spotify didn't bring you back?";
}
