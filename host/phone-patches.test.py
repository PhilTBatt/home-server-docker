import importlib.util
import base64
import hashlib
import json
import os
import pty
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

here = os.path.dirname(os.path.abspath(__file__))
counts = {"passed": 0, "failed": 0}
update = """#!/bin/bash
echo "rebuilt from ${2:0:7}" >> "$CALLS"
[ -z "${REBUILD_FAILS:-}" ] || git log --format=%s -1 | grep -q '^Revert' || exit 1
echo "Skipped. To install it later: sudo install host/runner.sh /usr/local/bin/home-hub-runner"
echo "Skipped. To install it later: sudo install -m 644 host/home-hub-look@.service /etc/systemd/system/home-hub-look@.service"
echo "Up to date."
"""
readme = """# Made up

### Running the tests on the server
```
git ls-files -z api > /dev/null && touch ../../tested; cat api/result.txt
```
"""


def check(what, wanted, got):
    if wanted == got:
        counts["passed"] += 1
        return
    counts["failed"] += 1
    print(f"FAIL: {what}\n  expected: {wanted}\n  got:      {got}")


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


class Key:
    def __init__(self, folder, name):
        self.file = os.path.join(folder, name + ".pem")
        subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", self.file], check=True, capture_output=True)
        self.spki = subprocess.run(["openssl", "pkey", "-in", self.file, "-pubout", "-outform", "DER"], check=True, capture_output=True).stdout

    def answer(self, text, **odd):
        said = {"type": "webauthn.get", "challenge": b64(hashlib.sha256(text.encode()).digest()), "origin": "https://hub.home", "crossOrigin": False, **odd.get("client", {})}
        client = json.dumps(said, separators=(",", ":")).encode()
        authenticator = hashlib.sha256(odd.get("site", "hub.home").encode()).digest() + bytes([odd.get("flags", 5)]) + bytes(4)
        signature = subprocess.run(["openssl", "dgst", "-sha256", "-sign", self.file], input=authenticator + hashlib.sha256(client).digest(), check=True, capture_output=True).stdout
        return "\n".join(["patches-proof", b64(client), b64(authenticator), b64(signature), ""])


class Server:
    def __init__(self):
        self.work = tempfile.mkdtemp(prefix="phone-patches-")
        self.hub = os.path.join(self.work, "server")
        self.chat = os.path.join(self.work, "chat")
        self.calls = os.path.join(self.work, "calls")
        self.env = {"PATH": os.environ["PATH"], "HOME": self.work, "LANG": "C.UTF-8", "CALLS": self.calls, "PATCHES_MIN_DISK_MB": "1", "PATCHES_MIN_MEM_MB": "1", "HOME_HUB_PHONE_LOOK": "0.1", "GIT_AUTHOR_NAME": "a", "GIT_AUTHOR_EMAIL": "a@example.com", "GIT_COMMITTER_NAME": "a", "GIT_COMMITTER_EMAIL": "a@example.com"}
        origin = os.path.join(self.work, "origin.git")
        self.git(self.work, "init", "-q", "--bare", "-b", "main", origin)
        self.git(self.work, "clone", "-q", origin, self.hub)
        for folder in ("host", "api", "docs/decisions", "jarvis"):
            os.makedirs(os.path.join(self.hub, folder))
        for name in ("patches.sh", "phone-patches.sh", "phone-patches.py", "zip-drop.py", "settings-check.sh"):
            shutil.copy(os.path.join(here, name), os.path.join(self.hub, "host", name))
        self.put("host/hub-update.sh", update)
        self.put("README.md", readme)
        self.put("api/result.txt", "ℹ tests 3\nℹ pass 3\nℹ fail 0\n")
        self.put("api/code.txt", "one\n")
        self.put("jarvis/whats-new.md", "- first\n")
        self.put("docs/decisions/0007-an-old-one.md", "# 0007\n")
        self.put(".gitignore", "patches/\napi/data/\nchores/\n")
        self.git(self.hub, "add", "-A")
        self.git(self.hub, "commit", "-q", "-m", "41: the start")
        self.git(self.hub, "push", "-q", "-u", "origin", "main")
        self.git(self.work, "clone", "-q", origin, self.chat)
        for folder in ("patches", "api/data/patches", "chores/results"):
            os.makedirs(os.path.join(self.hub, folder))
        self.key = Key(self.work, "phone")

    def put(self, name, text):
        with open(os.path.join(self.hub, name), "w", encoding="utf-8") as file:
            file.write(text)

    def git(self, where, *asked):
        return subprocess.run(["git", "-C", where, *asked], check=True, capture_output=True, text=True, env=self.env).stdout.strip()

    def subjects(self):
        return self.git(self.hub, "log", "--format=%s", "--reverse").split("\n")

    def zip(self, name, subject, text, file="api/code.txt"):
        self.git(self.chat, "fetch", "-q")
        self.git(self.chat, "checkout", "-q", "--detach", "origin/main")
        before = self.git(self.chat, "rev-parse", "HEAD")
        base = {"commit": before, "tree": self.git(self.chat, "rev-parse", "HEAD^{tree}")}
        with open(os.path.join(self.chat, file), "a", encoding="utf-8") as opened:
            opened.write(text + "\n")
        self.git(self.chat, "add", "-A")
        self.git(self.chat, "commit", "-q", "-m", name)
        patch = subprocess.run(["git", "-C", self.chat, "diff", "--binary", before, "HEAD"], check=True, capture_output=True, env=self.env).stdout
        about = {"format": 1, "name": name, "chat": "a test", "base": base, "needs": [], "records": [], "patches": [{"name": name, "file": f"01-{name}.patch", "subject": subject, "tree": self.git(self.chat, "rev-parse", "HEAD^{tree}"), "touches": ["api"], "settings": [], "data": False}]}
        with zipfile.ZipFile(os.path.join(self.hub, "patches", f"batch-{name}.zip"), "w") as archive:
            archive.writestr("batch.json", json.dumps(about))
            archive.writestr(f"01-{name}.patch", patch)

    def ask(self, *asked, **more):
        done = subprocess.run(["bash", "host/phone-patches.sh", *asked], cwd=self.hub, env={**self.env, **more}, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
        return done.returncode, (done.stdout + done.stderr).strip()

    def type(self, said, *asked):
        here_end, there_end = pty.openpty()
        going = subprocess.Popen(["bash", "host/phone-patches.sh", *asked], cwd=self.hub, env=self.env, stdin=there_end, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        os.close(there_end)
        os.write(here_end, (said + "\n").encode())
        out = going.communicate(timeout=30)[0]
        os.close(here_end)
        return going.returncode, out

    def pair(self, key=None, said="y"):
        self.put("api/data/patches/pair.json", json.dumps({"key": b64((key or self.key).spki)}))
        return self.type(said, "pair")

    def view(self):
        with open(os.path.join(self.hub, "chores/results/phone-patches.json"), encoding="utf-8") as file:
            return json.load(file)

    def proof(self, answer, **more):
        file = os.path.join(self.work, "proof")
        with open(file, "w", encoding="utf-8") as opened:
            opened.write(answer)
        return self.ask("proof", file, **more)

    def until(self, ready, most=40):
        ends = time.monotonic() + most
        while time.monotonic() < ends:
            try:
                view = self.view()
                if ready(view):
                    return view
            except (FileNotFoundError, ValueError):
                pass
            time.sleep(0.05)
        raise AssertionError(f"it never got there: {json.dumps(self.view())}")

    def start(self, **more):
        self.ask("offer")
        return self.proof(self.key.answer(self.view()["ask"]["text"]), **more)

    def end(self):
        shutil.rmtree(self.work, ignore_errors=True)


asking = lambda view: view["ask"] is not None and view["ask"]["kind"] in ("put in", "take out")
over = lambda view: view["doing"] is None and view["last"] is not None


def off_until_paired():
    server = Server()
    server.zip("lights", "the lights dim", "two")
    for asked in (["offer"], ["undo"], ["no"], ["proof", "/dev/null"]):
        check(f"with no phone paired, {asked[0]} does nothing", (65, "no phone is paired, so this is off: bash host/phone-patches.sh pair"), server.ask(*asked))
    server.put("api/data/patches/pair.json", json.dumps({"key": b64(server.key.spki)}))
    check("pairing needs his own terminal, so nothing the hub starts can do it", (65, "pair needs your own terminal, so nothing was done"), server.ask("pair"))
    code = hashlib.sha256(server.key.spki).hexdigest()[:12]
    went, out = server.pair(said="")
    check("Enter alone pairs nothing", (65, False), (went, os.path.exists(os.path.join(server.hub, "patches/.phone/key.pem"))))
    check("the code he compares is from the key itself", True, f"{code[:4]} {code[4:8]} {code[8:]}" in out)
    for odd in (b"\x30" * 91, server.key.spki[:-1], b""):
        server.put("api/data/patches/pair.json", json.dumps({"key": b64(odd)}))
        check("a key of another kind is refused", 65, server.type("y", "pair")[0])
    check("a yes pairs it", 0, server.pair()[0])
    check("the key is only his to read", 0o600, os.stat(os.path.join(server.hub, "patches/.phone/key.pem")).st_mode & 0o777)
    check("what the phone sent is cleared", False, os.path.exists(os.path.join(server.hub, "api/data/patches/pair.json")))
    check("and the hub can tell", True, server.view()["paired"] is not None)
    server.ask("offer")
    text = server.view()["ask"]["text"]
    server.ask("unpair")
    check("unpaired, an answer that was good a moment ago does nothing", 65, server.proof(server.key.answer(text))[0])
    check("and the hub is told", (None, None), (server.view()["paired"], server.view()["ask"]))
    server.end()


def only_his_phone():
    server = Server()
    server.pair()
    server.ask("offer")
    check("with nothing waiting there's nothing to say yes to", None, server.view()["ask"])
    server.zip("lights", "the lights dim", "two")
    server.ask("offer")
    ask = server.view()["ask"]
    digest = hashlib.sha256(open(os.path.join(server.hub, "patches/batch-lights.zip"), "rb").read()).hexdigest()
    check("what he signs names each zip by what's in it, and the version it goes on", [server.git(server.hub, "rev-parse", "HEAD"), f"{digest} batch-lights.zip"], ask["text"].split("\n")[4:-1])
    other = Key(server.work, "other")
    wrong = {
        "another phone's key": other.answer(ask["text"]),
        "another question": server.key.answer(ask["text"] + "x"),
        "another site": server.key.answer(ask["text"], site="example.com"),
        "another page": server.key.answer(ask["text"], client={"origin": "https://example.com"}),
        "a page inside another": server.key.answer(ask["text"], client={"crossOrigin": True}),
        "a pairing and not an answer": server.key.answer(ask["text"], client={"type": "webauthn.create"}),
        "no check of who he is": server.key.answer(ask["text"], flags=1),
        "nobody touching it": server.key.answer(ask["text"], flags=4),
        "nothing": "patches-proof\n",
        "a shape of its own": "patches-proof\n!\n!\n!\n",
    }
    good = server.key.answer(ask["text"]).split("\n")
    bad = good[3][:20] + ("A" if good[3][20] != "A" else "B") + good[3][21:]
    wrong["a changed signature"] = "\n".join([*good[:3], bad, ""])
    for name, answer in wrong.items():
        check(f"an answer from {name} is refused", 65, server.proof(answer)[0])
    check("and none of them ran a thing from the zip", (False, ["41: the start"]), (os.path.exists(os.path.join(server.hub, "patches/.phone/out.txt")), server.subjects()))
    server.zip("trains", "late trains", "three", "api/more.txt")
    check("a zip that came after the question stops it", (65, "the zips or the server changed since you were asked, so look again"), server.proof("\n".join(good)))
    check("and that answer can't be used again", (65, "that question has run out, so ask again"), server.proof("\n".join(good)))
    server.ask("offer")
    path = os.path.join(server.hub, "patches/.phone/ask.json")
    late = json.load(open(path))
    late["until"] = "2020-01-01T00:00:00Z"
    with open(path, "w", encoding="utf-8") as file:
        json.dump(late, file)
    check("a question that's run out takes no answer", (65, "that question has run out, so ask again"), server.proof(server.key.answer(late["text"])))
    os.symlink("/etc/hostname", os.path.join(server.hub, "patches/odd.zip"))
    check("a zip that's a link isn't left out quietly", 65, server.ask("offer")[0])
    server.end()


def in_and_out():
    server = Server()
    server.pair()
    server.zip("lights", "the lights dim", "two")
    check("his fingerprint starts the tests", (0, "started"), server.start())
    view = server.until(asking)
    check("nothing is in until he says yes again", ["41: the start"], server.subjects())
    check("what would go in is said", (["42: the lights dim" in server.git(os.path.join(server.hub), "log", "-1", "--format=%s", view["ask"]["about"]["tip"])], ["lights"], 42, 42), ([True], view["ask"]["about"]["in"], view["ask"]["about"]["first"], view["ask"]["about"]["last"]))
    check("it's asking, for an hour", ("put in", "asking"), (view["ask"]["kind"], view["doing"]["stage"]))
    check("a second run can't start on top", (65, "a run is already going"), server.ask("offer"))
    check("someone else's yes is refused", 65, server.proof(Key(server.work, "other").answer(view["ask"]["text"]))[0])
    check("and it's still waiting", "asking", server.view()["doing"]["stage"])
    check("his is passed on", (0, "the yes was passed on"), server.proof(server.key.answer(view["ask"]["text"])))
    view = server.until(over)
    check("then it's in and rebuilt", (["41: the start", "42: the lights dim"], "in", True), (server.subjects(), view["last"]["how"], os.path.exists(server.calls)))
    check("what's left to do by hand on the server is said", ["sudo install host/runner.sh /usr/local/bin/home-hub-runner", "sudo install -m 644 host/home-hub-look@.service /etc/systemd/system/home-hub-look@.service", "sudo systemctl daemon-reload"], view["last"]["todo"])
    check("what it printed is kept", True, any("42 to 42" in line or "42 is in" in line or "Done" in line for line in view["last"]["said"]))
    check("nothing's left waiting", (None, []), (view["ask"], sorted(set(os.listdir(os.path.join(server.hub, "patches/.phone"))) & {"ask.json", "asking", "answer"})))
    check("taking it out asks before anything's done", (0, "started"), server.ask("undo"))
    view = server.until(asking)
    check("and says which", ("take out", 42, 42), (view["ask"]["kind"], view["ask"]["about"]["first"], view["ask"]["about"]["last"]))
    check("it's still in", 2, len(server.subjects()))
    server.git(server.hub, "remote", "set-url", "origin", os.path.join(server.work, "gone.git"))
    server.proof(server.key.answer(view["ask"]["text"]))
    view = server.until(lambda one: over(one) and one["last"]["what"] == "undo")
    check("one fingerprint takes it out", ("out", "one\n"), (view["last"]["how"], open(os.path.join(server.hub, "api/code.txt")).read()))
    check("a push that didn't work is left for him to do", True, "git push" in view["last"]["todo"])
    server.end()


def who_sent_it():
    server = Server()
    server.pair()
    server.zip("lights", "the lights dim", "two")
    server.zip("trains", "late trains", "three", "api/more.txt")
    digest = hashlib.sha256(open(os.path.join(server.hub, "patches/batch-lights.zip"), "rb").read()).hexdigest()
    server.put("patches/.delivered.tsv", f"{digest}\t2026-12-31T12:00:00Z\tbatch-lights.zip\tthe lights chat\n")
    marked = ["batch-lights.zip, which says it's from the lights chat"]
    server.ask("offer")
    check("before the first yes, the zip Claude sent is marked and the one he copied isn't", marked, server.view()["ask"]["about"]["sent"])
    server.start()
    check("and again before the second", marked, server.until(asking)["ask"]["about"]["sent"])
    server.proof(server.key.answer(server.view()["ask"]["text"]))
    server.until(over)
    server.ask("undo")
    check("taking out says nothing of zips", [], server.until(asking)["ask"]["about"]["sent"])
    server.ask("no")
    server.until(over)
    spec = importlib.util.spec_from_file_location("phone_patches", os.path.join(server.hub, "host/phone-patches.py"))
    ours = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ours)
    ours.hub, ours.store = server.hub, os.path.join(server.hub, "patches")
    server.zip("late", "came during the tests", "five", "api/late.txt")
    digest = hashlib.sha256(open(os.path.join(server.hub, "patches/batch-late.zip"), "rb").read()).hexdigest()
    with open(os.path.join(server.hub, "patches/.delivered.tsv"), "a", encoding="utf-8") as file:
        file.write(f"{digest}\t2026-12-31T12:00:00Z\tbatch-late.zip\tthe late chat\n")
    check("one that came while the tests ran isn't shown as part of that run", ([], ["batch-late.zip, which says it's from the late chat"]), (ours.sent(["lights"]), ours.sent(["late"])))
    os.remove(os.path.join(server.hub, "patches/batch-late.zip"))
    server.zip("lights", "the lights dim", "four")
    server.ask("offer")
    check("a zip changed since it came isn't marked", [], server.view()["ask"]["about"]["sent"])
    server.end()


def no_and_late():
    server = Server()
    server.pair()
    server.zip("lights", "the lights dim", "two")
    server.start()
    server.until(asking)
    check("a no needs no fingerprint", 0, server.ask("no")[0])
    check("and nothing went in", ("no", ["41: the start"]), (server.until(over)["last"]["how"], server.subjects()))
    os.unlink(os.path.join(server.hub, "patches/.phone/last.json"))
    server.start(PATCHES_ASK_MOST="1")
    check("no answer in time is a no", ("late", ["41: the start"]), (server.until(over)["last"]["how"], server.subjects()))
    os.unlink(os.path.join(server.hub, "patches/.phone/last.json"))
    server.start(REBUILD_FAILS="yes")
    view = server.until(asking)
    server.proof(server.key.answer(view["ask"]["text"]))
    view = server.until(over)
    check("a rebuild that fails takes it back out, and it isn't called in", ("put back", "one\n"), (view["last"]["how"], open(os.path.join(server.hub, "api/code.txt")).read()))
    server.end()


def a_run_cut_off():
    server = Server()
    server.pair()
    server.zip("lights", "the lights dim", "two")
    subprocess.run(["bash", "host/patches.sh", "apply", "--yes"], cwd=server.hub, env={**server.env, "PATCHES_STOP_AFTER": "merge"}, stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
    if not os.path.exists(os.path.join(server.hub, "patches/.state")):
        head = server.git(server.hub, "rev-parse", "HEAD")
        raise AssertionError(f"the run wasn't cut off part way: {head}")
    check("with a run that never finished, taking out is refused", (65, "the last run never finished, so finish that first"), server.ask("undo"))
    asked = {"PATCHES_ASK": os.path.join(server.hub, "patches/.phone")}
    done = subprocess.run(["bash", "host/patches.sh", "apply"], cwd=server.hub, env={**server.env, **asked}, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
    check("a run for the phone never finishes one he wasn't asked about", (1, True), (done.returncode, "wasn't asked about that" in done.stdout + done.stderr))
    server.ask("offer")
    check("finishing it is what he's asked", "finish", server.view()["ask"]["kind"])
    server.proof(server.key.answer(server.view()["ask"]["text"]))
    view = server.until(over)
    check("and his fingerprint finishes it", ("in", False), (view["last"]["how"], os.path.exists(os.path.join(server.hub, "patches/.state"))))
    server.end()


def cut(server, at, *asked):
    subprocess.run(["bash", "host/patches.sh", *asked, "--yes"], cwd=server.hub, env={**server.env, "PATCHES_STOP_AFTER": at}, stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
    check(f"the run was cut off at {at}", True, os.path.exists(os.path.join(server.hub, "patches/.state")))


def one_that_comes_after_his_yes():
    server = Server()
    server.zip("late", "the heating too", "three")
    late, kept = os.path.join(server.hub, "patches/batch-late.zip"), os.path.join(server.work, "late.zip")
    shutil.move(late, kept)
    server.zip("lights", "the lights dim", "two")
    server.pair()
    tools = os.path.join(server.work, "tools")
    os.mkdir(tools)
    with open(os.path.join(tools, "flock"), "w", encoding="utf-8") as file:
        file.write(f'#!/bin/bash\n[ ! -f "{kept}" ] || mv "{kept}" "{late}"\nexec {shutil.which("flock")} "$@"\n')
    os.chmod(os.path.join(tools, "flock"), 0o755)
    server.start(PATH=tools + os.pathsep + server.env["PATH"])
    view = server.until(asking)
    check("a zip that lands between his fingerprint and the tests isn't run or offered", (True, ["lights"], ["batch-late.zip came after you said yes on the phone, so it waits for the next time."]), (os.path.exists(late), view["ask"]["about"]["in"], view["ask"]["about"]["left"]))
    server.ask("no")
    server.end()


def finishing_runs_no_new_zip():
    server = Server()
    server.pair()
    server.zip("lights", "the lights dim", "two")
    cut(server, "state", "apply")
    server.ask("offer")
    server.zip("late", "a zip that came after", "three", "api/more.txt")
    server.proof(server.key.answer(server.view()["ask"]["text"]))
    view = server.until(lambda one: over(one) or asking(one))
    check("finishing a run that had changed nothing never goes on to the zips, which weren't signed for", ("nothing", None, ["41: the start"]), ((view["last"] or {}).get("how"), view["ask"], server.subjects()))
    check("and there's nothing left to finish", False, view["unfinished"])
    server.end()


def an_undo_cut_off():
    server = Server()
    server.pair()
    server.zip("lights", "the lights dim", "two")
    subprocess.run(["bash", "host/patches.sh", "apply", "--yes"], cwd=server.hub, env=server.env, stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
    cut(server, "merge", "undo")
    server.ask("undo")
    check("the hub is told a run never finished, as soon as he asks for anything", True, server.view()["unfinished"])
    server.ask("offer")
    server.proof(server.key.answer(server.view()["ask"]["text"]))
    view = server.until(over)
    check("finishing an undo says it's out, with its number", ("out", 42, 42), (view["last"]["how"], view["last"]["about"].get("first"), view["last"]["about"].get("last")))
    check("and it isn't unfinished any more", False, view["unfinished"])
    server.end()


def jarvis_stays_down():
    server = Server()
    server.pair()
    print_only = server.ask("run", "test", "99")
    check("a run with no lock to hold goes nowhere", True, print_only[0] != 0)
    spec = importlib.util.spec_from_file_location("phone_patches", os.path.join(here, "phone-patches.py"))
    ours = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ours)
    told = lambda outcome, did: ours.ending("stopped", f"outcome\t{outcome}\ndid\t{did}\nfirst\t42\nlast\t43\n".encode())
    check("in, with Jarvis still stopped, is still in", ("in without jarvis", {"first": 42, "last": 43}), told("jarvis", "apply"))
    check("and out is out", "out without jarvis", told("jarvis", "undo")[0])
    found = lambda line: bool(ours.todo_shape.match(line))
    check("only an install or a push counts as left to do", [True, True, False, False, False], [found("host/a.sh: sudo install host/a.sh /usr/local/bin/a"), found("The push didn't work. What's in here is right; push it yourself later with: git push"), found("host/restore.sh: nothing to install or do. You run it from this folder to try a whole restore: sudo bash host/restore.sh try"), found("42: sudo install a thing"), found("the test says: git push")])
    server.end()


for one in (off_until_paired, only_his_phone, in_and_out, who_sent_it, no_and_late, a_run_cut_off, one_that_comes_after_his_yes, finishing_runs_no_new_zip, an_undo_cut_off, jarvis_stays_down):
    try:
        one()
    except Exception as error:
        counts["failed"] += 1
        print(f"FAIL: {one.__name__} stopped: {type(error).__name__}: {str(error)[:1500]}")
print(f"{counts['passed']} passed, {counts['failed']} failed")
sys.exit(1 if counts["failed"] else 0)
