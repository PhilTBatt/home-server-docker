export const robotsReadTools = ["get_robot", "get_robot_run"];
export const robotsActionTools = ["start_robot_run", "stop_robot_run"];
export const robotsWallTools = ["show_robot_run"];
export const robotGoalWords: Readonly<Record<string, string>> = { far: "go far", fast: "go fast", step: "climb a step", push: "stay up when pushed", turn: "turn to a target", carry: "carry a weight", energy: "use the least energy", explore: "explore rooms with furniture" };
export const saidGenerations = 60;
export const mostSaidGenerations = 2000;
export const robotOddRun = "start a robot evolution run in a way the hub won't accept";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function startRobotRunText(input: unknown): string {
  if (!isObject(input) || Object.keys(input).some((key) => !["robot", "goal", "generations"].includes(key))) return robotOddRun;
  const { robot, goal, generations = saidGenerations } = input;
  if (typeof robot !== "string" || (robot !== "open" && !/^[0-9a-f]{8}$/.test(robot))) return robotOddRun;
  if (typeof goal !== "string" || !Object.hasOwn(robotGoalWords, goal)) return robotOddRun;
  if (typeof generations !== "number" || !Number.isInteger(generations) || generations < 1 || generations > mostSaidGenerations) return robotOddRun;
  return `start evolving ${robot === "open" ? "the robot open in the studio" : `the saved robot ${robot}`} on the server to ${robotGoalWords[goal]}, for ${generations} ${generations === 1 ? "generation" : "generations"} (it runs at the lowest priority, pauses while I talk, and tells your phone when it ends)`;
}

export const robotQuestions: Readonly<Record<string, string>> = {
  stop_robot_run: "stop the robot evolution run that's going on the server (what it has found so far is kept)",
};
