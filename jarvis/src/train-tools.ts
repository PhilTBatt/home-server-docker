import { disruptionReadTools } from "./disruption-tools.js";

export const trainReadTools = ["get_train_run", "get_journeys", ...disruptionReadTools];
export const trainWallTools = ["show_train_run", "show_journeys"];
