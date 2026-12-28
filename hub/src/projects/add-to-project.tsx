import { useEffect, useState } from "preact/hooks";
import { askMaking, holds, inPlace, isMakingReply, oddMakingWords, piecesLine, projectIn, putIn, startProject, takeOut, type Answer, type Making, type Piece } from "../../making.js";

export const readingWords = "Looking for your projects…";
export const unsavedWords = "It isn't saved yet. Change something and it saves itself, then you can add it.";

const loginDoors: Readonly<Record<string, string>> = { circuit: "/#circuits", pc: "/#pc", design: "/#forge", robot: "/#robots" };

export type AddToProjectProps = { thing: Piece | null; ask?: typeof askMaking };

function why(answer: Answer): string {
  return `${answer.ok ? oddMakingWords : answer.words}.`;
}

export function AddToProject({ thing, ask = askMaking }: AddToProjectProps) {
  const [projects, setProjects] = useState<Making[] | null>(null);
  const [said, setSaid] = useState(readingWords);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(false);
  const key = thing === null ? "" : `${thing.kind} ${thing.id}`;

  useEffect(() => {
    let live = true;
    if (thing === null) return;
    void ask("").then((answer) => {
      if (!live) return;
      const reply = answer.ok && isMakingReply(answer.reply) ? answer.reply : null;
      setProjects(reply?.projects ?? null);
      setOut(answer.status === 401);
      setSaid(reply === null ? (answer.status === 401 ? "Log in to see your projects, then come back." : `Couldn't read your projects: ${why(answer)}`) : reply.guest ? "Your projects are hidden while the hub's in guest mode." : reply.damaged ? "Your projects can't be read just now." : "");
    });
    return () => {
      live = false;
    };
  }, [key]);

  if (thing === null) return <p class="mk-said">{unsavedWords}</p>;

  const settle = (answer: Answer, words: (project: Making) => string, trouble: string): void => {
    const project = answer.ok ? projectIn(answer.reply) : null;
    setBusy(false);
    setOut(answer.status === 401);
    setSaid(answer.status === 401 ? `${trouble}. Log in, then come back.` : project === null ? `${trouble}: ${why(answer)}` : words(project));
    if (project !== null) setProjects((now) => inPlace(now, project));
  };
  const tap = async (project: Making): Promise<void> => {
    const inIt = holds(project, thing);
    setBusy(true);
    settle(inIt ? await takeOut(project, thing) : await putIn(project, thing), (one) => (inIt ? `Taken out of ${one.name}.` : `Added to ${one.name}.`), inIt ? "Couldn't take it out" : "Couldn't add it");
  };
  const start = async (event: Event): Promise<void> => {
    event.preventDefault();
    const called = name.trim();
    if (called === "") {
      setSaid("Give the project a name.");
      return;
    }
    setBusy(true);
    const answer = await startProject(called, thing);
    if (answer.ok) setName("");
    settle(answer, (one) => `Started ${one.name}, with this in it.`, "Couldn't start it");
  };

  return (
    <div class="mk-add">
      <p class="mk-said" role="status">
        {said}
      </p>
      {out ? (
        <a class="mk-start mk-login" href={loginDoors[thing.kind] ?? "/"}>
          Log in
        </a>
      ) : null}
      {projects === null || projects.length === 0 ? null : (
        <ul class="mk-list">
          {projects.map((project) => (
            <li key={project.id}>
              <button type="button" class="mk-one" aria-pressed={holds(project, thing)} disabled={busy} onClick={() => void tap(project)}>
                <span class="mk-name">{project.name}</span>
                <span class="mk-line">{holds(project, thing) ? "In it" : piecesLine(project)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {projects === null ? null : (
        <form class="mk-new" onSubmit={(event) => void start(event)}>
          <label class="mk-label">
            A new project
            <input class="mk-box" maxLength={60} autocomplete="off" placeholder="Desk lamp" value={name} onInput={(event) => setName(event.currentTarget.value)} />
          </label>
          <button type="submit" class="mk-start" disabled={busy}>
            Start it
          </button>
        </form>
      )}
    </div>
  );
}
