import { goBack } from "../../studio/back.js";
import { BackIcon } from "../../studio/icons.js";

export const BackLink = () => (
  <a class="stu-back" href="/#studios" aria-label="Back to the hub" onClick={goBack}>
    <BackIcon prefix="stu" />
  </a>
);
