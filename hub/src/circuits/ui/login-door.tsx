import { loginDoor, loginWords } from "../api.js";

export function LoginDoor({ words }: { words: string | null }) {
  return words?.includes(loginWords) === true ? (
    <a class="cs-pill cs-login-door" href={loginDoor}>
      Log in
    </a>
  ) : null;
}
