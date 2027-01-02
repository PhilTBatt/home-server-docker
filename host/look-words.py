import base64
import datetime
import hashlib
import json
import os
import re
import sys
import time

utc = datetime.timezone.utc
week = 7 * 24 * 60 * 60
kept_for = week + 24 * 60 * 60
most_kinds = 200
most_at_once = 1000
most_line = 4000
most_groups = 40
most_events = 80
noise = re.compile(r"^#\d+ (?!.*(?:ERROR|error TS|failed))|^npm notice\b")


def text_of(path, most=8 * 1024 * 1024):
    try:
        handle = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        return ""
    with os.fdopen(handle, encoding="utf-8", errors="replace") as file:
        return file.read(most)


def put(path, text):
    new = path + ".new"
    with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600), "w", encoding="utf-8") as file:
        file.write(text)
    os.replace(new, path)


def rows_of(path):
    return [line.split("\t") for line in text_of(path).split("\n") if line]


def number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def spoken(seconds):
    seconds = int(seconds)
    if seconds < 60:
        return f"{seconds} sec"
    minutes = (seconds + 30) // 60
    if minutes < 60:
        return f"{minutes} min"
    return f"{minutes // 60} h {minutes % 60} min"


def stamp(at):
    return datetime.datetime.fromtimestamp(at, utc).strftime("%Y-%m-%d %H:%M")


def since(text):
    try:
        return datetime.datetime.fromisoformat(text[:19].replace("Z", "")).replace(tzinfo=utc).timestamp()
    except ValueError:
        return None


def plain(path):
    lines = text_of(path).split("\n")
    kept, left, blank = [], 0, False
    for line in lines:
        if noise.match(re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", line)):
            left += 1
            continue
        if not line.strip() and blank:
            continue
        blank = not line.strip()
        kept.append(line)
    text = "\n".join(kept)
    return text + (f"\n({left} lines of Docker's and npm's own progress were left out.)\n" if left else "")


def failing(folder):
    found = []
    try:
        names = sorted(name for name in os.listdir(folder) if name.endswith(".txt"))
    except OSError:
        return found
    for name in names:
        lines = text_of(os.path.join(folder, name)).split("\n")
        heads = [at for at, line in enumerate(lines) if line.strip().startswith("✖ failing tests")]
        if heads:
            said = [line for line in lines[heads[-1] + 1:] if line.strip()][:14]
        else:
            said = [line for line in lines if re.search(r"^FAIL|error TS\d|^npm error", line)][:14]
            if not said:
                said = [line for line in lines if line.strip()][-14:]
        found.append((name[:-4], said))
    return found


headlines = {
    "in": "Worked. The patches are in and running.",
    "out": "Worked. The patches are out and the version before them is running.",
    "jarvis": "The change is in and the hub has it, but Jarvis didn't start.",
    "put back": "Failed, and put itself right. The patches were taken back out and the old version is running.",
    "back without jarvis": "Failed, and was put back except for Jarvis. The patches were taken back out and the hub runs the old version, but Jarvis didn't start.",
    "refused": "Refused, so this run changed nothing on the server.",
    "half": "Failed part way, and the server needs a hand. The code changed, but the rebuild didn't finish.",
    "saved": "Stopped part way. The code changed, but the rebuild stopped because files had changes that weren't committed.",
    "tests": "Failed. A test failed, so nothing on the server changed.",
    "download": "Stopped. A download didn't arrive, so not every test could run. No test failed and nothing on the server changed.",
    "missing": "Stopped. A package the tests need isn't on the server, so not every test could run. No test failed and nothing on the server changed.",
    "nothing fits": "Failed. None of the waiting patches could go in, so nothing on the server changed.",
    "setting": "Stopped. A settings file has a line that would stop the hub or Jarvis starting, so nothing on the server changed.",
    "ignored": "Failed. The patches add a file git is told to ignore, so nothing on the server changed.",
    "no": "Stopped at the question. The answer wasn't yes, so nothing on the server changed.",
    "meanwhile": "Stopped. Files were changed while it ran and weren't committed, so nothing on the server changed.",
    "nothing": "Nothing was waiting, so nothing was done.",
}
nexts = {
    "in": "nothing. To take them out again: bash host/patches.sh undo",
    "out": "nothing.",
    "jarvis": "see why Jarvis didn't start with: home-hub-jarvis attach",
    "put back": "a chat has to fix the batch before it's tried again. The error is above.",
    "back without jarvis": "see why Jarvis didn't start with: home-hub-jarvis attach. A chat has to fix the batch before it's tried again. The error is above.",
    "refused": "whatever its last lines say.",
    "half": "once the error above is put right: bash host/patches.sh apply, which carries on from the rebuild.",
    "saved": "commit those files or put them back, then: bash host/patches.sh apply, which carries on from the rebuild.",
    "tests": "a chat has to fix what failed. get_failed_tests has everything each one printed.",
    "download": "check the internet, then run it again: bash host/patches.sh apply",
    "missing": "put the package back with the command the run printed, then run it again: bash host/patches.sh apply",
    "nothing fits": "a chat has to rebuild what was left out on the server's version.",
    "setting": "fix the line it names, then run it again: bash host/patches.sh apply",
    "ignored": "a chat has to take that file out of the batch.",
    "no": "",
    "meanwhile": "commit those files or put them back, then run it again: bash host/patches.sh apply",
    "nothing": "nothing.",
}
with_words = {"put back", "back without jarvis", "refused", "half", "saved", "missing", "setting", "ignored", "nothing", "jarvis"}


def report(path, failures):
    facts, lists, steps = {}, {}, []
    for line in sys.stdin.read().split("\n"):
        key, tab, value = line.partition("\t")
        if not tab:
            continue
        if key == "step":
            name, tab, rest = value.partition("\t")
            seconds, tab, words = rest.partition("\t")
            if seconds.isdigit():
                steps.append((name, int(seconds), words or name))
        elif key in ("in", "left", "built", "fixed"):
            lists.setdefault(key, []).append(value)
        else:
            facts[key] = value
    lines = plain(path).split("\n")
    went, how = facts.get("exit", ""), facts.get("how", "")
    changed = facts.get("before") != facts.get("after")
    if (facts.get("finished") != "yes" and how in ("", "in", "out")) or (how == "refused" and changed):
        how = ""
        moved = changed or facts.get("unfinished") == "yes"
        head = "Cut off before it had finished. " + ("The code had already changed, so what's running may not match it." if moved else "Nothing on the server had changed.")
        after = "carry on from where it stopped: bash host/patches.sh apply" if moved else f"run it again: bash host/patches.sh {facts.get('did')}"
    elif how in headlines:
        head, after = headlines[how], nexts[how]
        if how == "no":
            after = f"run it again when you're ready: bash host/patches.sh {facts.get('did')}" + (". Tests that passed in the last day aren't run again." if facts.get("did") == "apply" else "")
        if how == "refused" and facts.get("unfinished") == "yes":
            head += " The run before it still hasn't finished."
        if how == "in" and facts.get("resumed") == "yes":
            head = "Worked. It finished a run that had stopped before."
    else:
        head = f"Ended with exit {went}."
        after = "do what its last lines say."
    said = [head, ""]
    began, ended, waited = (number(facts.get(key)) for key in ("began", "ended", "waited"))
    if began and ended:
        took = max(0, ended - began)
        said.append(f"What it was: {facts.get('did', 'a run')}, started {stamp(began)} UTC, took {spoken(took)}" + (f", {spoken(waited)} of it waiting for an answer" if waited and waited >= 30 else "") + ".")
    first, last = facts.get("first", "0"), facts.get("last", "0")
    if first != "0" and how in ("in", "out", "jarvis", "put back", "back without jarvis", "half", "saved"):
        said.append(f"Patches: {first}" + ("" if first == last else f" to {last}") + (", " + ", ".join(lists["in"]) if lists.get("in") else "") + ".")
    elif lists.get("in"):
        said.append(f"Tried: {', '.join(lists['in'])}.")
    said.append("Left out: " + ("nothing." if not lists.get("left") else ""))
    said += [f"  {one}" for one in lists.get("left", [])]
    if (facts.get("did") != "apply" or facts.get("resumed") == "yes" or how == "refused") and not lists.get("left"):
        said.pop()
    if lists.get("built"):
        said.append(f"Built on top of something that went in first: {', '.join(lists['built'])}.")
    if lists.get("fixed"):
        said.append(f"Claude Code changed something to make it fit, {len(lists['fixed'])} times.")
    if facts.get("data", "0") != "0" and how in ("in", "out", "jarvis"):
        said.append(f"{facts['data']} of them changed how saved data is written.")
    if facts.get("pushed") == "no":
        said.append("The push to GitHub didn't work, so it's only on the server. Push it with: git push")
    tests = [line.strip() for line in lines if re.match(r"^  (?:api|ears|mcp|jarvis|hub|host/[A-Za-z0-9-]+\.test\.sh): |^  Pages, phrases, settings and docs line up|^  These don't line up", line) and "that's being run once more" not in line]
    if any("Tests were skipped" in line for line in lines):
        said.append("Tests: skipped (PATCHES_TESTS=no).")
    elif tests:
        said += ["Tests:"] + [f"  {one}" for one in tests[-40:]]
    if steps:
        said.append("How long each part took, slowest first:")
        said += [f"  {spoken(seconds)}, {words}" for name, seconds, words in sorted(steps, key=lambda one: -one[1])[:12]]
        if len(steps) > 12:
            said.append(f"  and {len(steps) - 12} quicker ones")
    if how == "tests":
        for name, words in failing(failures):
            said += [f"What failed in {name}:"] + [f"  {line}" for line in words]
    elif how in with_words or how not in headlines:
        end = next((at for at, line in enumerate(lines) if line.startswith(("The rebuild failed, or the hub didn't come back.", "You stopped it. So the patches"))), len(lines))
        before = [line for line in lines[:end] if line.strip()]
        at = next((line for line in reversed(before) if re.match(r"^Step \d+(?: of \d+)?: ", line)), "")
        if at and how != "nothing":
            said.append(f"Where it stopped: {re.sub(r', (?:usually|not timed).*$', '', at)}.")
        errors = [line for line in before if re.search(r"(?i)\berror\b|failed|didn't come back|not staying up", line)][-8:]
        tail = before[-12:]
        shown = [line for line in errors if line not in tail]
        if shown:
            said += ["Lines that look like the error:"] + [f"  {line}" for line in shown]
        said += ["The last thing it said before that:" if end < len(lines) else "The last thing it said:"] + [f"  {line}" for line in tail]
        if how in ("half", "back without jarvis") and end < len(lines):
            said += ["How it ended after that:"] + [f"  {line}" for line in lines[end:] if line.strip()][-12:]
    said += [f"Next: {after}"]
    return "\n".join(said) + "\n"


def cut(path, oldest, most=None):
    rows = [row for row in rows_of(path) if (number(row[0]) or 0) >= oldest]
    if most:
        rows = rows[-most:]
    put(path, "".join("\t".join(row) + "\n" for row in rows))


def remember(folder):
    given = json.loads(sys.stdin.read())
    now = given["at"]
    at = str(int(now))
    with open(os.path.join(folder, "samples.tsv"), "a", encoding="utf-8") as file:
        file.write("\t".join([at] + [str(one) for one in given["sample"]]) + "\n")
    with open(os.path.join(folder, "errors.tsv"), "a", encoding="utf-8") as file:
        for service, count in given["errors"].items():
            if count > 0:
                file.write(f"{at}\t{service}\t{count}\n")
    before_path = os.path.join(folder, "seen.json")
    try:
        before = json.loads(text_of(before_path))
    except ValueError:
        before = {}
    events = []
    boot = given.get("boot")
    if boot and before.get("boot") and abs(boot - before["boot"]) > 60:
        events.append((boot, "the server", "started up"))
    apps = given.get("apps")
    old = before.get("apps")
    if apps is not None and old is not None:
        for name, now_is in apps.items():
            was = old.get(name)
            began = since(now_is["started"]) or now
            if not 0 < began <= now:
                began = now
            if was is None:
                events.append((now, name, "is new here"))
                continue
            again = now_is["started"] != was["started"]
            if now_is["id"] != was["id"]:
                events.append((began, name, "was made again, as an update or a changed setting does"))
            elif now_is["restarts"] > was["restarts"]:
                times = now_is["restarts"] - was["restarts"]
                events.append((began, name, "stopped and was started again by Docker" + (f", {times} times" if times > 1 else "")))
            elif again:
                events.append((began, name, "was started again"))
            if now_is["state"] != "running" and (was["state"] == "running" or again):
                events.append((now, name, f"stopped, exit {now_is['exit']}" + (", out of memory" if now_is["oom"] else "")))
        events += [(now, name, "was taken away") for name in old if name not in apps]
    with open(os.path.join(folder, "events.tsv"), "a", encoding="utf-8") as file:
        for when, name, words in events:
            file.write(f"{int(when)}\t{name}\t{words}\n")
    cut_at = before.get("cut")
    if not cut_at or now - cut_at > 6 * 60 * 60:
        cut_at, oldest = now, now - kept_for
        for name in ("samples.tsv", "errors.tsv"):
            cut(os.path.join(folder, name), oldest)
        cut(os.path.join(folder, "events.tsv"), oldest, 1000)
        for name in os.listdir(folder):
            if re.fullmatch(r"kinds-[a-z0-9][a-z0-9_.-]{0,40}\.json", name) and os.path.getmtime(os.path.join(folder, name)) < oldest:
                os.unlink(os.path.join(folder, name))
    put(before_path, json.dumps({"boot": boot or before.get("boot"), "apps": apps if apps is not None else old, "cut": cut_at}))


def shape(line):
    line = re.sub(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?(?:Z|[+-]\d\d:?\d\d)?", "", line)
    line = re.sub(r"[0-9a-fA-F]{8,}(?:-[0-9a-fA-F]{4,})*", "#", line)
    return hashlib.sha256(re.sub(r"\d+", "#", line)[:300].encode("utf-8", "replace")).hexdigest()[:16]


def kinds_of(folder, service):
    try:
        return json.loads(text_of(os.path.join(folder, f"kinds-{service}.json")))
    except ValueError:
        return {"kinds": {}, "short": 0}


def keep_lines(folder, service):
    kept = kinds_of(folder, service)
    found, last, lines, newest = kept["kinds"], None, 0, 0
    for row in sys.stdin.read().split("\n"):
        when, space, line = row.partition(" ")
        at, line = since(when), line[:most_line].replace("\r", "")
        if at is None or not line.strip():
            continue
        lines, newest = lines + 1, max(newest, at)
        if line[:1] in (" ", "\t"):
            if last is not None and len(last["under"]) < 3:
                last["under"].append(line)
            continue
        last = found.setdefault(shape(line), {"count": 0, "first": at, "last": at, "days": {}})
        last["count"] += 1
        last["first"], last["last"] = min(last["first"], at), max(last["last"], at)
        last["line"], last["under"] = line, []
        day = stamp(at)[:10]
        last["days"][day] = last["days"].get(day, 0) + 1
    if not lines:
        return
    if lines >= most_at_once:
        kept["short"] = newest
    for one in found.values():
        one["days"] = {day: count for day, count in one["days"].items() if day >= stamp(newest - kept_for)[:10]}
    kept["kinds"] = {name: one for name, one in sorted(found.items(), key=lambda one: -one[1]["last"])[:most_kinds] if one["last"] >= newest - kept_for}
    put(os.path.join(folder, f"kinds-{service}.json"), json.dumps(kept))


def history(folder, now, hours, step):
    start = (int(now) // 3600 + 1) * 3600 - hours * 3600
    samples = [[number(one) for one in row] for row in rows_of(os.path.join(folder, "samples.tsv")) if len(row) == 6]
    errors = [(number(row[0]), row[1], int(row[2])) for row in rows_of(os.path.join(folder, "errors.tsv")) if len(row) == 3 and row[2].isdigit()]
    events = [(number(row[0]), row[1], row[2]) for row in rows_of(os.path.join(folder, "events.tsv")) if len(row) == 3]
    said = []
    if not samples:
        return "Nothing has been kept yet.\n"
    first = min(row[0] for row in samples if row[0])
    said.append(f"All times are UTC. Kept since {stamp(max(first, now - week))}; anything before that isn't known.")
    said.append("From | hottest C | least memory free MB | most swap used MB | least disk free MB | highest load | error lines")
    for at in range(start, int(now) + 1, step * 3600):
        mine = [row for row in samples if row[0] and at <= row[0] < at + step * 3600]
        if not mine:
            if first < at + step * 3600 <= now:
                said.append(f"{stamp(at)} | nothing was measured, so the server or the timer was off")
            continue

        def pick(which, how):
            found = [row[which] for row in mine if row[which] is not None]
            return f"{how(found):g}" if found else "not known"

        counts = {}
        for when, service, count in errors:
            if at <= when < at + step * 3600:
                counts[service] = counts.get(service, 0) + count
        worst = sorted(counts.items(), key=lambda one: (-one[1], one[0]))
        words = ", ".join(f"{service} {count}" for service, count in worst[:6]) + (f" and {len(worst) - 6} more" if len(worst) > 6 else "")
        said.append(f"{stamp(at)} | {pick(1, max)} | {pick(2, min)} | {pick(3, max)} | {pick(4, min)} | {pick(5, max)} | {words or 'none'}")
    mine = sorted(one for one in events if one[0] and one[0] >= start)
    said.append("")
    said.append("What started, stopped or restarted: " + ("nothing." if not mine else f"the last {most_events} of {len(mine)}." if len(mine) > most_events else ""))
    said += [f"  {stamp(when)}, {name} {words}" for when, name, words in mine[-most_events:]]
    return "\n".join(said) + "\n"


def in_days(one, start):
    return sum(count for day, count in one["days"].items() if day >= stamp(start)[:10])


def errors_of(folder, service, now):
    kept = kinds_of(folder, service)
    found = sorted((one for one in kept["kinds"].values() if one["last"] >= now - week), key=lambda one: -one["last"])
    if not found:
        return ""
    said = [f"Error lines from {service} in the last 7 days, the same ones put together with the newest of each, newest first. All times are UTC." + (f" Only the newest {most_groups} kinds of {len(found)} are here." if len(found) > most_groups else "")]
    if kept["short"] >= now - week:
        said.append(f"It logged more than {most_at_once} of them at once at least once, so the counts are at least these.")
    for one in found[:most_groups]:
        days = ", ".join(f"{day[5:]}: {count}" for day, count in sorted(one["days"].items()) if day >= stamp(now - week)[:10])
        said.append("")
        said.append(f"{in_days(one, now - week)} times, first {stamp(one['first'])}, last {stamp(one['last'])} ({days})" if one["count"] > 1 else f"Once, {stamp(one['first'])}")
        said.append(one["line"])
        said += one["under"]
    return "\n".join(said) + "\n"


held_open_ms = 10000


def keep_answers(kept, answers, now):
    steps, routes, since_when = answers["steps"], answers["routes"], answers["since"]
    if kept.get("steps") != steps:
        kept = {"steps": steps, "days": {}, "last": {}, "since": ""}
    last = kept["last"] if kept["since"] == since_when else {}
    day = kept["days"].setdefault(stamp(now)[:10], {})
    for route, one in routes.items():
        if not re.fullmatch(r"[A-Z]{3,7} /[A-Za-z0-9/:|*._-]{0,150}", route):
            continue
        before = last.get(route, [0] * len(one["steps"]))
        fresh = [count - was for count, was in zip(one["steps"], before)]
        if sum(fresh) > 0:
            mine = day.setdefault(route, {"steps": [0] * len(fresh), "most": 0})
            mine["steps"] = [a + b for a, b in zip(mine["steps"], fresh)]
            mine["most"] = max(mine["most"], one["most"])
    kept["last"], kept["since"] = {route: one["steps"] for route, one in routes.items()}, since_when
    kept["days"] = {day: found for day, found in kept["days"].items() if day > stamp(now - week)[:10]}
    return kept


def lasting(ms):
    return f"{ms} ms" if ms < 1000 else f"{ms / 1000:g} s" if ms < 10000 else f"{round(ms / 1000)} s"


def within(steps, share):
    wanted, seen = sum(steps) * share, 0
    for at, count in enumerate(steps):
        seen += count
        if seen >= wanted:
            return at
    return len(steps) - 1


def speed(folder, now):
    path = os.path.join(folder, "speed.json")
    try:
        kept = json.loads(text_of(path))
    except ValueError:
        kept = {"steps": [], "days": {}}
    try:
        given = json.loads(sys.stdin.read())
    except ValueError:
        given = {}
    if given.get("answers"):
        kept = keep_answers(kept, given["answers"], now)
        put(path, json.dumps(kept))
    steps_ms = kept["steps"]
    routes = {}
    for day in kept["days"].values():
        for route, one in day.items():
            mine = routes.setdefault(route, {"steps": [0] * (len(steps_ms) + 1), "most": 0})
            mine["steps"] = [a + b for a, b in zip(mine["steps"], one["steps"])]
            mine["most"] = max(mine["most"], one["most"])

    def limit(at):
        return f"within {lasting(steps_ms[at])}" if at < len(steps_ms) else f"over {lasting(steps_ms[-1])}"

    said = ["How long the hub took to answer over the last 7 days, slowest first. It's the hub's own time: not the trip to the phone or the TV, nor drawing the page. A name with a colon stands for any one of them, like a model's."]
    often = [(route, one) for route, one in routes.items() if sum(one["steps"]) >= 5]
    waits = [(route, one) for route, one in often if within(one["steps"], 0.5) >= sum(1 for most in steps_ms if most <= held_open_ms)]
    found = sorted((one for one in often if one not in waits), key=lambda one: (-within(one[1]["steps"], 0.9), -within(one[1]["steps"], 0.5), -one[1]["most"]))
    for route, one in found[:25]:
        said.append(f"  {route}: usually {limit(within(one['steps'], 0.5))}, 9 in 10 {limit(within(one['steps'], 0.9))}, slowest {lasting(one['most'])}, asked {sum(one['steps'])} times")
    if not found:
        said.append("  nothing has been asked often enough yet")
    if waits:
        said.append("Most likely held open on purpose until there's news, so not slow: " + ", ".join(sorted(route for route, one in waits)[:20]) + ".")
    said.append("")
    try:
        runs = given["runs"][:3]
    except (KeyError, TypeError):
        said.append("The speed check of the wall and the phone couldn't be read.")
        return "\n".join(said) + "\n"
    if not runs:
        said.append("How quickly the wall's pages open and draw isn't known: no speed check has been run. It's on the phone: Server, Health, Speed check. It takes two minutes with a screen showing the wall.")
    for run in runs:
        said.append(f"Speed check, {str(run['at'])[:16].replace('T', ' ')} UTC, ended: {run['end']}.")
        if run["phone"]:
            said.append(f"  The phone: {run['phone']['fps']} frames a second, longest wait {lasting(run['phone']['longestMs'])}.")
        for press in run["presses"]:
            said.append(f"  A press on the {'phone' if press['from'] == 'phone' else 'controller'} to the wall changing: {lasting(press['totalMs'])}, slowest {lasting(press['worstMs'])}.")
        for wall in run["walls"]:
            last = wall["since"]
            said.append(f"  The wall at {wall['wide']} by {wall['tall']}: {wall['fps']} frames a second, longest wait {lasting(wall['longestMs'])}. {last['stalls']} long stops in {last['minutes']} minutes" + (f", the worst {lasting(last['worstMs'])}" + (f" on {last['page']}" if last["page"] else "") if last["stalls"] else "") + ".")
            pages = sorted(wall["pages"], key=lambda one: -(one["openMs"] or 0))
            said += [f"    {one['page']}: opened in {lasting(one['openMs']) if one['openMs'] is not None else 'a time not known'}, {one['fps']} frames a second, longest wait {lasting(one['longestMs'])}" for one in pages[:8]]
    return "\n".join(said) + "\n"


folder_names = {"films": "Films", "shows": "Shows", "downloads": "Downloads", "app-hub": "The hub's own folder"}


def size(count):
    if count >= 1024 ** 3:
        return f"{count / 1024 ** 3:.1f} GB"
    return f"{round(count / 1024 ** 2)} MB"


def is_count(value):
    return type(value) is int and value >= 0


def table(title, at, total, free, parts):
    known = sum(count for name, count, sure in parts)
    rest = total - free - known
    said = [f"{title}: {size(total)} in all, {size(free)} free ({round(100 * (total - free) / total) if total else 0}% used). Split as it was at {at}."]
    said += [f"  {size(count)}{'' if sure else ' at least'}, {name}" for name, count, sure in sorted(parts, key=lambda one: -one[1]) if count >= 1024 ** 2]
    if rest >= 0:
        said.append(f"  {size(rest)}, the system and everything not measured")
    else:
        said.append("  The parts come to more than what's in use now, so something has shrunk since they were measured.")
    return said


def space(memory_path, disk_path, memory_total, memory_free, disk_total, disk_free):
    said = []
    safe = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}")
    try:
        memory = json.loads(text_of(memory_path, 65536))
        parts = [(one["name"], one["bytes"], True) for one in memory["apps"] if safe.fullmatch(one["name"]) and is_count(one["bytes"])]
        said += table("Memory", re.sub(r"[^0-9TZ:-]", "", memory["at"]), memory_total, memory_free, parts)
    except (ValueError, KeyError, TypeError):
        said.append(f"Memory: {size(memory_total)} in all, {size(memory_free)} free. What's using it couldn't be measured.")
    said.append("")
    try:
        disk = json.loads(text_of(disk_path, 65536))
        missed = [one for one in disk["missed"] if safe.fullmatch(one)]
        parts = [(folder_names.get(one["id"], one["id"].removeprefix("app-") + "'s data"), one["bytes"], one["whole"] is True) for one in disk["folders"] if safe.fullmatch(one["id"]) and is_count(one["bytes"])]
        for key, name in (("images", "Docker images in use"), ("oldImages", "old Docker images nothing uses, which can be cleared"), ("buildLeftovers", "leftovers from building, which can be cleared"), ("volumes", "Docker's own storage for apps")):
            if is_count(disk.get(key)):
                parts.append((name, disk[key], True))
        said += table("Disk", re.sub(r"[^0-9TZ:-]", "", disk["at"]), disk_total, disk_free, parts)
        spare = sum(disk[key] for key in ("oldImages", "buildLeftovers") if is_count(disk.get(key)))
        if spare >= 1024 ** 3:
            said.append(f"About {size(spare)} of that is old images and build leftovers. bash host/old-builds.sh on the server says what would go, and only clears it when told to.")
        if missed:
            said.append(f"Not measured: {', '.join(missed)}.")
    except (ValueError, KeyError, TypeError):
        said.append(f"Disk: {size(disk_total)} in all, {size(disk_free)} free. What's using it couldn't be measured yet.")
    return "\n".join(said) + "\n"


def keep_space(folder, disk_path):
    path = os.path.join(folder, "space-days.json")
    try:
        disk = json.loads(text_of(disk_path, 65536))
        at = since(disk["at"])
        sizes = {folder_names.get(one["id"], one["id"].removeprefix("app-") + "'s data"): one["bytes"] for one in disk["folders"] if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", one["id"]) and is_count(one["bytes"]) and one["whole"] is True}
        sizes.update({name: disk[key] for key, name in (("images", "Docker images in use"), ("oldImages", "old Docker images"), ("buildLeftovers", "leftovers from building"), ("volumes", "Docker's own storage")) if is_count(disk.get(key))})
    except (ValueError, KeyError, TypeError):
        return
    try:
        kept = json.loads(text_of(path))
    except ValueError:
        kept = []
    if at is None or (kept and kept[-1]["at"] >= at):
        return
    put(path, json.dumps([one for one in kept if one["at"] >= at - kept_for] + [{"at": at, "sizes": sizes}]))


def went_in(commits, runs, start):
    said = [f"  {stamp(at)}, {head}" for at, head in runs if at >= start]
    mine = [subject for at, subject in commits if at >= start]
    if mine:
        said.append(f"  {len(mine)} change{'' if len(mine) == 1 else 's'} to the code, newest first:")
        said += [f"    {subject}" for subject in mine[:20]]
        if len(mine) > 20:
            said.append(f"    and {len(mine) - 20} more, down to: {mine[-1]}")
    return said or ["  nothing"]


def broke(folder, start, now, backup):
    said = []
    if backup.startswith("Last backup: didn't work"):
        said.append("  " + backup)
    for row in rows_of(os.path.join(folder, "events.tsv")):
        at = number(row[0])
        if len(row) == 3 and at and at >= start and row[2].startswith(("stopped", "was taken away", "started up")):
            said.append(f"  {stamp(at)}, {row[1]} {row[2]}")
    if len(said) > 20:
        said = said[:1] + [f"  and {len(said) - 20} more of these, which get_history has"] + said[-19:]
    began = min((number(row[0]) or now for row in rows_of(os.path.join(folder, "samples.tsv"))), default=now)
    start = max(start, began + 86400)
    for name in sorted(os.listdir(folder)):
        found = re.fullmatch(r"kinds-([a-z0-9][a-z0-9_.-]{0,40})\.json", name)
        if found is None:
            continue
        fresh = [one for one in kinds_of(folder, found.group(1))["kinds"].values() if one["first"] >= start]
        if fresh:
            said.append(f"  {found.group(1)}: {len(fresh)} kind{'' if len(fresh) == 1 else 's'} of error line not seen before in what's kept, {sum(in_days(one, start) for one in fresh)} lines")
    return said or ["  nothing"]


def not_running(folder):
    try:
        apps = json.loads(text_of(os.path.join(folder, "seen.json"))).get("apps") or {}
    except ValueError:
        apps = {}
    return sorted(name for name, one in apps.items() if one["state"] != "running")


def filling(folder, start, now):
    rows = [[number(one) for one in row] for row in rows_of(os.path.join(folder, "samples.tsv")) if len(row) == 6]
    mine = [row for row in rows if row[0] and row[0] >= start - 600 and row[4] is not None]
    if len(rows) < 2 or rows[-1][0] - rows[0][0] < 600:
        return ["  not known yet, it hasn't been measured for long enough"]
    if len(mine) < 2 or mine[-1][0] - mine[0][0] < 600:
        return ["  too soon after that to tell"]
    first, last = mine[0], mine[-1]
    lost = first[4] - last[4]
    said = [f"  the disk: {last[4] / 1024:.1f} GB free, " + ("the same as then" if abs(lost) < 100 else f"{abs(lost) / 1024:.1f} GB {'less' if lost > 0 else 'more'} than then")]
    days = (last[0] - first[0]) / 86400
    if lost >= 1024 and days >= 1:
        said[0] += f". At that rate it's full in about {round(last[4] / (lost / days))} days"
    try:
        spaces = json.loads(text_of(os.path.join(folder, "space-days.json")))
    except ValueError:
        spaces = []
    before = next((one for one in reversed(spaces) if one["at"] <= start), spaces[0] if spaces else None)
    if before is not None and spaces[-1]["at"] > before["at"]:
        grew = sorted(((size_now - before["sizes"][name], name) for name, size_now in spaces[-1]["sizes"].items() if name in before["sizes"]), reverse=True)
        said += [f"    {name}: {size(more)} more" for more, name in grew[:5] if more >= 100 * 1024 ** 2]
    least = [min(row[2] for row in rows if row[2] is not None and row[0] and when(row[0])) for when in (lambda at: at >= start,) if any(row[2] is not None and row[0] and when(row[0]) for row in rows)]
    if least:
        said.append(f"  the memory: at its fullest it had {least[0]:g} MB free")
    return said


def changes(folder, shown, asked, now, backup):
    commits = []
    for line in sys.stdin.read().split("\n"):
        at, tab, subject = line.partition("\t")
        if tab and number(at):
            commits.append((number(at), subject[:300]))
    runs = []
    for name in ("last-report.txt", "last-report-2.txt", "last-report-3.txt", "last-report-4.txt", "last-report-5.txt"):
        head = text_of(os.path.join(shown, name), 2000).split("\n")[0]
        if head:
            runs.append((os.stat(os.path.join(shown, name)).st_mtime, "a patch run: " + head[:300]))
    spans = [(now - week, "Over the last 7 days")]
    if asked:
        spans.insert(0, (max(asked, now - week), f"Since this was last asked, {stamp(asked)}" + (", which is more than 7 days ago, so only the last 7 days" if asked < now - week else "")))
        if asked < now - week:
            spans.pop()
    down = not_running(folder)
    said = ["All times are UTC."] + ([f"Not running now, on purpose or not: {', '.join(down)}."] if down else [])
    for start, title in spans:
        said += ["", f"{title}:", "Went in:"] + went_in(commits, runs, start) + ["Broke:"] + broke(folder, start, now, backup) + ["Filling up:"] + filling(folder, start, now)
    return "\n".join(said) + "\n"


most_picture = 1024 * 1024
no_picture = {
    "asleep": "no screen had the wall on show",
    "nobody": "no screen with the wall open answered",
    "camera": "a camera's picture was on it, and those never leave the server",
    "room": "the picture of your own room was on it, and that never leaves the server",
    "code": "the Wi-Fi code was on it",
    "talk": "it showed what's being said to Jarvis, or by him",
    "old": "what was on it is one of the older pages, which can't be pictured",
    "guest": "the hub is in guest mode",
    "locked": "the hub is locked down",
    "busy": "it was still changing pages",
    "failed": "the screen couldn't make one",
}


def is_picture(raw):
    return raw[:3] == b"\xff\xd8\xff" and raw[-2:] == b"\xff\xd9" and len(raw) <= most_picture


def put_picture(path, raw):
    new = path + ".new"
    with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600), "wb") as file:
        file.write(raw)
    os.replace(new, path)


def picture(shown):
    path = os.path.join(shown, "picture.jpg")
    head, line, rest = sys.stdin.buffer.read(3 * most_picture).partition(b"\n")
    try:
        facts = json.loads(head)
        why = facts.get("why")
        raw = base64.b64decode(rest, validate=True) if why is None else b""
    except (ValueError, AttributeError):
        why, raw, facts = "silent", b"", {}
    if why is None and not is_picture(raw):
        why = "failed"
    if why is not None:
        if os.path.lexists(path):
            os.unlink(path)
        return f"No picture now: {no_picture.get(why, 'the hub gave no answer') if isinstance(why, str) else 'the hub gave no answer'}.\n"
    put_picture(path, raw)
    page = facts.get("page")
    page = page if isinstance(page, str) and re.fullmatch(r"[a-z][a-z0-9-]{0,30}", page) else "a page"
    return f"The wall, showing: {page}.\n"


fault_id = re.compile(r"[0-9a-f]{8}")
fault_from = {"room": "said in the room", "phone": "said on the phone", "button": "sent with the button in the app"}


def one_line(value, most=600):
    return re.sub(r"\s+", " ", value).strip()[:most] if isinstance(value, str) else ""


def fault_time(value, seconds=True):
    at = since(value) if isinstance(value, str) else None
    return "at a time that wasn't kept" if at is None else datetime.datetime.fromtimestamp(at, utc).strftime("%Y-%m-%d %H:%M:%S" if seconds else "%Y-%m-%d %H:%M")


def faults_in(text):
    try:
        given = json.loads(text)
    except ValueError:
        return None, "silent"
    if not isinstance(given, dict):
        return None, "silent"
    if given.get("why") in ("off", "guest", "locked"):
        return [], given["why"]
    listed = given.get("faults")
    if not isinstance(listed, list):
        return None, "silent"
    return [one for one in listed if isinstance(one, dict) and isinstance(one.get("id"), str) and fault_id.fullmatch(one["id"]) and since(str(one.get("at")))][:20], None


def fault_list():
    listed, why = faults_in(sys.stdin.read())
    if why == "silent":
        return "silent\n"
    return f"{why or 'told'}\n" + "".join(f"{one['id']} {int(since(one['at']))} {'yes' if one.get('picture') == 'yes' else 'no'}\n" for one in listed)


def part(title, rows, none):
    return ["", title] + ([f"  {row}" for row in rows] or [f"  {none}"])


def each(value):
    return [one for one in value if isinstance(one, dict)] if isinstance(value, list) else []


def page_up(value, inside):
    if not isinstance(value, dict) or not one_line(value.get("page")):
        return None
    more = one_line(value.get(inside), 60)
    return one_line(value["page"], 60) + (f", {more}" if more else "")


def turn_row(one):
    where = {"room": "in the room", "phone": "on the phone", "typed": "typed"}.get(one.get("where"), "somewhere")
    said = one_line(one.get("said"))
    left = {"outside": "left out, as it held words from outside", "private": "left out, as it was private"}.get(one.get("missing"), "not kept")
    return [f"{fault_time(one.get('at'))}, {where}. Asked: {one_line(one.get('asked')) or 'not kept'}", f"  Jarvis: {said or left}"]


def fault_words(mark):
    listed, _ = faults_in(sys.stdin.read())
    fault = next((one for one in listed or [] if one["id"] == mark), None)
    if fault is None:
        sys.exit(1)
    words = one_line(fault.get("words"))
    picture = fault.get("picture")
    said = [f"{fault_time(fault['at'])} UTC, {fault_from.get(fault.get('from'), 'sent')}: {words or 'no words with it'}", "", "All times are UTC."]
    said.append(f"The wall was showing: {page_up(fault.get('wall'), 'tab') or 'not known'}.")
    said.append(f"The phone was showing: {page_up(fault.get('phone'), 'view') or 'not known'}.")
    patch = fault.get("patch")
    known = isinstance(patch, dict) and type(patch.get("number")) is int
    said.append(f"The newest patch then: {patch['number']}, put in {fault_time(patch.get('at'), False)}." if known else "The newest patch then: not known.")
    if picture == "yes":
        said.append("The wall's picture: one was taken. It comes with this only while the wall's picture is switched on.")
    elif picture == "waiting":
        said.append("The wall's picture: still being taken.")
    elif picture in no_picture:
        said.append(f"The wall's picture: none, as {no_picture[picture]}.")
    else:
        said.append("The wall's picture: none, as it was switched off.")
    said += part("What was asked and answered just before, oldest first:", [row for one in sorted(each(fault.get("turns")), key=lambda one: str(one.get("at"))) for row in turn_row(one)], "nothing was kept")
    said += part("What happened in the house and the hub:", [f"{fault_time(one.get('at'))}: {one_line(one.get('title'), 300)}" for one in each(fault.get("events"))], "nothing was noted")
    said += part("Answers from the hub that failed:", [f"{fault_time(one.get('at'))}: {one_line(one.get('method'), 10)} {one_line(one.get('route'), 200)} answered {one_line(str(one.get('status')), 10)} after {one_line(str(one.get('ms')), 12)} ms" for one in each(fault.get("failed"))], "none")
    said += part("Errors on the phone's own page:", [f"{fault_time(one.get('at'))}: {one_line(one.get('what'), 400)} ({one_line(one.get('where'), 200) or 'place not known'})" for one in each(fault.get("pageErrors"))], "none were sent")
    return "\n".join(said) + "\n"


def fault_picture(shown, mark):
    if not fault_id.fullmatch(mark):
        sys.exit(1)
    try:
        raw = base64.b64decode(sys.stdin.buffer.read(2 * most_picture).strip(), validate=True)
    except ValueError:
        raw = b""
    if not is_picture(raw):
        sys.exit(1)
    put_picture(os.path.join(shown, f"fault-{mark}.jpg"), raw)


kinds = {"pad": "game pad", "controller": "controller", "shortcuts": "button pad", "roombox": "room box", "filamentbox": "filament box", "doorboard": "door sensor", "windowboard": "window sensor", "test": "test board", "robot": "robot", "nunchuk": "Nunchuk", "camera": "camera", "handheld": "3DS", "face": "Jarvis's face", "littlescreen": "little screen", "clipon": "clip-on", "oldphone": "old phone or tablet"}


def gadgets(folder, now):
    try:
        given = json.loads(sys.stdin.read())
    except ValueError:
        given = {}
    if given.get("why") in ("locked", "guest", "off"):
        return {"locked": "The hub is locked down, so it isn't saying which gadgets are on.\n", "guest": "The hub is in guest mode, so it isn't saying which gadgets are on.\n", "off": "Gadgets are switched off on the hub.\n"}[given["why"]]
    listed = given.get("gadgets")
    if not isinstance(listed, list):
        return "The hub couldn't be asked about its gadgets.\n"
    path = os.path.join(folder, "gadgets.json")
    try:
        before = json.loads(text_of(path))
    except ValueError:
        before = {}
    code = re.compile(r"[0-9a-f]{12}")
    said, kept, count = [], {}, {}
    for one in listed[:32]:
        kind, mark = one.get("kind"), str(one.get("id"))
        if kind not in kinds or not re.fullmatch(r"[a-z0-9-]{1,24}", mark):
            continue
        count[kind] = count.get(kind, 0) + 1
        name = kinds[kind] + (f" {count[kind]}" if count[kind] > 1 else "")
        heard = since(str(one.get("heardAt") or "")) or number(before.get(mark))
        if heard and heard > now + 300:
            heard = None
        if heard:
            kept[mark] = heard
        plugged = one.get("plugged") is True
        if plugged or (heard and now - heard < 90):
            words = ["on now"]
        elif heard:
            words = [f"off, last heard {stamp(heard)} UTC ({spoken(now - heard)} before this)"]
        else:
            words = ["not heard since this page began keeping track"]
        runs, wants = one.get("runs"), one.get("wants")
        if isinstance(runs, str) and code.fullmatch(runs):
            words.append(f"runs version {runs}" + (", which is the newest" if runs == wants else f", and {wants} is ready for it" if isinstance(wants, str) and code.fullmatch(wants) else ""))
        elif isinstance(wants, str) and code.fullmatch(wants):
            words.append(f"hasn't said which version it runs since the hub last started; the newest is {wants}")
        board = re.sub(r"[^A-Za-z0-9 ._+-]", "", str(one.get("board") or ""))[:60].strip()
        if board:
            words.append(f"says it's a {board}")
        if one.get("last") in ("done", "back"):
            words.append("its last update went in" if one["last"] == "done" else "its last update didn't work, so it went back to the version before")
        said.append(f"{name[0].upper()}{name[1:]}: {'; '.join(words)}.")
    put(path, json.dumps(kept))
    if not said:
        return "No gadgets have joined the hub.\n"
    return f"{len(said)} gadgets have joined the hub. They're listed by what they are, never by the names they were given.\n" + "\n".join(f"  {line}" for line in said) + "\n"


def note(path):
    try:
        given = json.loads(text_of(path, 300000))
        title, text = given["title"], given["text"]
    except (ValueError, KeyError, TypeError):
        sys.exit(1)
    if type(title) is not str or type(text) is not str or not 1 <= len(title) <= 80 or not text.strip() or len(text.encode("utf-8", "replace")) > 45000:
        sys.exit(1)
    return title, text


def main():
    what, *given = sys.argv[1:]
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if what == "plain":
        out = plain(given[0])
    elif what == "report":
        out = report(*given)
    elif what == "remember":
        out = remember(given[0])
    elif what == "keep-lines":
        out = keep_lines(*given)
    elif what == "history":
        out = history(given[0], float(given[1]), int(given[2]), int(given[3]))
    elif what == "errors":
        out = errors_of(given[0], given[1], float(given[2]))
    elif what == "speed":
        out = speed(given[0], float(given[1]))
    elif what == "space":
        out = space(given[0], given[1], *(int(one) for one in given[2:6]))
    elif what == "keep-space":
        out = keep_space(given[0], given[1])
    elif what == "changes":
        out = changes(given[0], given[1], number(given[2]), float(given[3]), given[4])
    elif what == "picture":
        out = picture(given[0])
    elif what == "fault-list":
        out = fault_list()
    elif what == "fault-words":
        out = fault_words(given[0])
    elif what == "fault-picture":
        out = fault_picture(*given)
    elif what == "gadgets":
        out = gadgets(given[0], float(given[1]))
    elif what == "note":
        title, text = note(given[0])
        out = json.dumps({"title": title, "text": text, "timed": True}, ensure_ascii=False) + "\n"
    elif what == "note-words":
        given = json.loads(sys.stdin.read())
        out = f"A note\n{given['title']}\n{given['text']}\n"
    else:
        sys.exit(2)
    sys.stdout.write(out or "")


if __name__ == "__main__":
    main()
