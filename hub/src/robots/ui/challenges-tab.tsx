import { plaSource, plaAlso } from "../sources.js";
import { useEffect, useRef, useState } from "preact/hooks";
import { sentence, type Board, type Hub, type TryRow } from "../api.js";
import { challenges, type Challenge } from "../challenges.js";
import type { Robot } from "../model.js";
import { pla } from "../parts.js";
import { rangeWords, strengthOf, strengthSays } from "../strength.js";
import { Fold, Note, Panel, saveFirst, type Say, type Told } from "./bits.js";

export type ChallengesProps = { away: boolean; guests: boolean; robot: Robot; robotId: string | null; dirty: boolean; hub: Hub; onWatch: (challenge: Challenge) => void; onPrint: (robot: Robot, name: string) => Promise<Told>; say: Say };

export function boardOf(boards: readonly Board[] | null, challenge: Challenge): TryRow[] {
  return boards?.find((one) => one.id === challenge.id)?.board ?? [];
}

export function ChallengesTab({ away, guests, robot, robotId, dirty, hub, onWatch, onPrint, say }: ChallengesProps) {
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<{ id: string; words: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = async (): Promise<void> => {
    const got = await hub.boards();
    if (got.ok) setBoards(got.value);
    setProblem(got.ok ? null : `Couldn't read the scores. ${sentence(got.words)}`);
  };
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);
  useEffect(() => {
    if (guests) setBoards(null);
    else void load();
  }, [away, guests]);
  const attempt = async (challenge: Challenge): Promise<void> => {
    const need = challenge.needs(robot);
    if (need !== null) return setLast({ id: challenge.id, words: need });
    const unsaved = saveFirst(robotId, dirty);
    if (unsaved !== null) return setLast({ id: challenge.id, words: unsaved });
    setBusy(challenge.id);
    onWatch(challenge);
    const got = await hub.attempt(challenge.id, { saved: robotId as string });
    setBusy(null);
    const tell = (words: string, bad: boolean): void => (live.current ? setLast({ id: challenge.id, words }) : say(`${challenge.name}: ${words}`, bad));
    if (!got.ok) return tell(`No score. ${sentence(got.words)}`, true);
    const tried = got.value;
    tell(tried.scored ? `${tried.score} ${challenge.unit}${tried.place >= 0 ? `, number ${tried.place + 1} on the board` : ", not in the top ten"}. ${tried.facts}` : `${tried.why} ${tried.facts}`.trim(), !tried.scored);
    if (tried.scored) setBoards((before) => (before === null ? before : before.map((one) => (one.id === challenge.id ? { ...one, board: tried.board } : one))));
  };
  const print = async (row: TryRow): Promise<void> => {
    setBusy(row.id);
    const got = await hub.tried(row.id);
    const done = got.ok ? await onPrint(got.value.robot, row.name) : { words: sentence(got.words), bad: true };
    say(done.words, done.bad);
    setBusy(null);
  };
  const strength = strengthOf(robot, 5000);
  return (
    <div class="rb-tray" aria-label="Challenges">
      {challenges.map((challenge) => {
        const rows = boardOf(boards, challenge);
        return (
          <Panel title={challenge.name} aside={challenge.mark === null ? undefined : `The mark: ${challenge.mark} ${challenge.unit}`}>
            <ul class="rb-list">
              {challenge.rules.map((rule) => (
                <li>{rule}</li>
              ))}
            </ul>
            {challenge.id === "hold" ? (
              <Fold title="What 5 kg does to it">
                <Note>{strength.weakest === null ? "With 5 kg on its body, no printed part of this robot is bent." : `With 5 kg on its body, this robot's weakest part (${strength.weakest.part}) could take ${rangeWords(strength.weakest.low, strength.weakest.high)} that load before it breaks.`}{strength.busiest !== null && strength.busiest.share > 1 ? ` Its servo ${strength.busiest.joint} would need ${strength.busiest.share.toFixed(1)} times its stall torque to hold it.` : ""}{strength.tips ? " Its weight sits outside its feet, so it would tip." : ""}</Note>
                <Note>{strengthSays}</Note>
                <p class="rb-source">
                  <a href={plaSource} rel="noreferrer noopener" target="_blank">Bambu's PLA Basic sheet</a>
                  {" · "}
                  <a href={plaAlso} rel="noreferrer noopener" target="_blank">Prusament's PLA sheet</a>
                </p>
              </Fold>
            ) : null}
            <div class="rb-row">
              <button type="button" class="rb-pill rb-grow" disabled={busy !== null || guests} onClick={() => void attempt(challenge)}>
                {busy === challenge.id ? "Trying…" : "Try my robot"}
              </button>
            </div>
            {last !== null && last.id === challenge.id ? (
              <p class="rb-said" role="status">
                {last.words}
              </p>
            ) : null}
            {guests ? null : boards === null ? (
              <Note tone={problem === null ? "plain" : "warn"}>{problem ?? "Reading the scores…"}</Note>
            ) : rows.length === 0 ? (
              <Note>Nobody has scored yet.</Note>
            ) : (
              <ol class="rb-board">
                {rows.map((row, at) => (
                  <li class="rb-board-row">
                    <span class="rb-board-score">{`${row.score} ${challenge.unit}`}</span>
                    <span class="rb-board-who">{`${row.who === "you" ? "You" : "The evolver"}: ${row.name}`}</span>
                    {at < 3 ? (
                      <button type="button" class="rb-pill" disabled={busy !== null} onClick={() => void print(row)}>
                        To the print list
                      </button>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        );
      })}
      {guests ? <Note>Scores are kept for the owner's saved robots, so tries are off while guests are here.</Note> : null}
      <Note>The score that counts is the server's: it runs your saved robot through the same physics, so the board can't be talked into anything. What you watch here is the same run, worked out on this page.</Note>
    </div>
  );
}
