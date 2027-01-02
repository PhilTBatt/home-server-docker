import base64
import binascii
import datetime
import errno
import fcntl
import hashlib
import hmac
import json
import os
import re
import secrets
import signal
import stat
import subprocess
import sys
import tempfile
import time

site = "hub.home"
origin = "https://hub.home"
start_minutes = 10
answer_minutes = 60
most_zips = 20
most_zip_bytes = 64 * 1024 * 1024
most_said = 40
point_start = bytes.fromhex("3059301306072a8648ce3d020106082a8648ce3d03010703420004")
name_shape = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.zip$")
commit_shape = re.compile(r"^[0-9a-f]{40}$")
todo_shape = re.compile(r"^(?:(?:[\w@.-]+(?:/[\w@.-]+)+|Skipped\. To install it later): (sudo install .+)|The push didn't work\..*: (git push))$")
endings = {"in": "in", "out": "out", "put back": "put back", "back without jarvis": "put back", "half": "half", "nothing": "nothing"}
step_shape = re.compile(r"^Step \d{1,3} of \d{1,3}: [ -~]{1,200}$")

hub = os.environ.get("HOME_HUB_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
store = os.path.join(hub, "patches")
own = os.path.join(store, ".phone")
shown = os.path.join(hub, "chores", "results", "phone-patches.json")
offered = os.path.join(hub, "api", "data", "patches", "pair.json")
key_file = os.path.join(own, "key.pem")
facts_file = os.path.join(own, "paired.json")
ask_file = os.path.join(own, "ask.json")
asking_file = os.path.join(own, "asking")
answer_file = os.path.join(own, "answer")
last_file = os.path.join(own, "last.json")
ended_file = os.path.join(own, "ended")
out_file = os.path.join(own, "out.txt")
lock_file = os.path.join(own, "run.lock")


class Refused(Exception):
    pass


def now():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)


def stamp(at):
    return at.strftime("%Y-%m-%dT%H:%M:%SZ")


def plain(text, most=200):
    return "".join(one for one in re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", text) if " " <= one <= "~").strip()[:most]


def own_folder():
    os.makedirs(own, mode=0o700, exist_ok=True)
    if os.path.islink(own) or os.stat(own).st_uid != os.getuid():
        raise Refused("patches/.phone isn't a folder of yours, so nothing was done")
    os.chmod(own, 0o700)


def write(path, text, mode=0o600):
    folder, name = os.path.split(path)
    made, part = tempfile.mkstemp(prefix="." + name + ".", dir=folder)
    try:
        with os.fdopen(made, "w", encoding="utf-8") as file:
            file.write(text)
        os.chmod(part, mode)
        os.replace(part, path)
    except BaseException:
        gone(part)
        raise


def gone(path):
    try:
        os.unlink(path)
    except FileNotFoundError:
        pass


def read(path, most=65536):
    try:
        file = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError as error:
        if error.errno in (errno.ENOENT, errno.ELOOP, errno.ENXIO, errno.ENOTDIR):
            return None
        raise
    with os.fdopen(file, "rb") as opened:
        if not stat.S_ISREG(os.fstat(opened.fileno()).st_mode):
            return None
        found = opened.read(most + 1)
    return None if len(found) > most else found


def read_json(path, most=65536):
    found = read(path, most)
    try:
        value = json.loads(found) if found is not None else None
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def unpacked(text, most):
    if not isinstance(text, str) or len(text) > most or not re.fullmatch(r"[A-Za-z0-9_-]+", text):
        raise Refused("the phone's answer wasn't in a shape this takes")
    try:
        return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
    except (binascii.Error, ValueError):
        raise Refused("the phone's answer wasn't in a shape this takes") from None


def paired():
    facts = read_json(facts_file)
    return facts if facts is not None and read(key_file) is not None else None


def show(**more):
    facts = paired()
    ask = read_json(ask_file) if facts is not None else None
    if ask is not None and ask["until"] <= stamp(now()):
        ask = None
    body = {"at": stamp(now()), "paired": None if facts is None else facts["at"], "code": None if facts is None else facts["code"], "doing": None, "ask": None if ask is None else {key: ask[key] for key in ("kind", "text", "until", "about")}, "last": read_json(last_file), "unfinished": unfinished(), **more}
    write(shown, json.dumps(body) + "\n")


def git(*asked):
    return subprocess.run(["git", "-C", hub, *asked], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL).stdout.strip()


def head():
    found = git("rev-parse", "HEAD")
    if not commit_shape.match(found):
        raise Refused("git couldn't say which version the server is on")
    return found


def zips():
    found = []
    for name in sorted(os.listdir(store)):
        path = os.path.join(store, name)
        if not name.endswith(".zip"):
            continue
        if not name_shape.match(name) or os.path.islink(path) or not os.path.isfile(path):
            raise Refused("patches/ holds a zip with an odd name, so put these in over SSH")
        content = read(path, most_zip_bytes)
        if content is None:
            raise Refused(f"{name} is too big to check from the phone")
        found.append((name, hashlib.sha256(content).hexdigest()))
    if len(found) > most_zips:
        raise Refused(f"there are more than {most_zips} zips, so clear some over SSH first")
    return found


def zip_drop(*asked):
    try:
        return subprocess.run([sys.executable, "-I", os.path.join(hub, "host", "zip-drop.py"), *asked], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=30).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""


def sent(batches=None):
    found = []
    for name in sorted(os.listdir(store)):
        if not name_shape.match(name) or len(found) == most_zips:
            continue
        path = os.path.join(store, name)
        who = zip_drop("sent", store, path)
        if who and (batches is None or zip_drop("named", path) in batches):
            found.append(plain(f"{name}, which says it's from {who}"))
    return found


def unfinished():
    return os.path.lexists(os.path.join(store, ".state"))


def make_ask(kind, minutes, lines, about):
    until = stamp(now() + datetime.timedelta(minutes=minutes))
    text = "\n".join(["Home Hub patches", kind, secrets.token_hex(16), until, *lines]) + "\n"
    write(ask_file, json.dumps({"kind": kind, "text": text, "until": until, "about": about}))


def lines_now(kind):
    return [head(), *(f"{digest} {name}" for name, digest in ([] if kind == "finish" else zips()))]


def running():
    with open(lock_file, "a", encoding="utf-8") as file:
        try:
            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return True
    return False


def need_pair():
    if paired() is None:
        raise Refused("no phone is paired, so this is off: bash host/phone-patches.sh pair")


def offer():
    need_pair()
    if running():
        raise Refused("a run is already going")
    gone(ask_file)
    gone(asking_file)
    gone(answer_file)
    try:
        subprocess.run(["bash", os.path.join(hub, "host", "patches.sh"), "list"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=100)
    except subprocess.TimeoutExpired:
        show()
        raise Refused("looking at the zips took too long, so try again") from None
    found = [] if unfinished() else zips()
    if unfinished() or found:
        kind = "finish" if unfinished() else "test"
        make_ask(kind, start_minutes, lines_now(kind), {"zips": [name for name, _ in found], "sent": sent() if kind == "test" else []})
    show()


def signed(ask, client, authenticator, signature):
    try:
        said = json.loads(client)
    except ValueError:
        raise Refused("the phone's answer couldn't be read") from None
    wanted = base64.urlsafe_b64encode(hashlib.sha256(ask["text"].encode()).digest()).rstrip(b"=").decode()
    if not isinstance(said, dict) or said.get("type") != "webauthn.get" or said.get("origin") != origin or said.get("crossOrigin") not in (None, False):
        raise Refused("the phone's answer didn't come from the hub's own page")
    if not isinstance(said.get("challenge"), str) or not hmac.compare_digest(said["challenge"].encode(), wanted.encode()):
        raise Refused("the phone's answer was for something else, so ask again")
    if len(authenticator) < 37 or not hmac.compare_digest(authenticator[:32], hashlib.sha256(site.encode()).digest()):
        raise Refused("the phone's answer didn't come from the hub's own page")
    if authenticator[32] & 5 != 5:
        raise Refused("the phone didn't check it was you")
    with tempfile.NamedTemporaryFile(dir=own) as file:
        file.write(signature)
        file.flush()
        checked = subprocess.run(["openssl", "dgst", "-sha256", "-verify", key_file, "-signature", file.name], input=authenticator + hashlib.sha256(client).digest(), capture_output=True, timeout=30)
    if checked.returncode != 0 or checked.stdout.strip() != b"Verified OK":
        raise Refused("that isn't the phone that was paired")


def proof(path):
    need_pair()
    lines = (read(path, 4096) or b"").decode("ascii", "replace").split("\n")
    if len(lines) != 5 or lines[0] != "patches-proof" or lines[4] != "":
        raise Refused("the phone's answer wasn't in a shape this takes")
    client, authenticator, signature = unpacked(lines[1], 1200), unpacked(lines[2], 400), unpacked(lines[3], 200)
    ask = read_json(ask_file)
    if ask is None or ask["until"] <= stamp(now()):
        raise Refused("that question has run out, so ask again")
    signed(ask, client, authenticator, signature)
    gone(ask_file)
    kind = ask["kind"]
    if kind in ("put in", "take out"):
        waiting = read(asking_file)
        if waiting is None or not running():
            raise Refused("nothing is waiting for an answer any more")
        write(answer_file, "yes " + ask["text"].split("\n")[5] + "\n")
        show(doing={"what": "undo" if kind == "take out" else "test", "stage": "going", "line": None, "since": stamp(now())})
        print("the yes was passed on")
        return
    if (kind == "finish") != unfinished() or ask["text"].split("\n")[4:-1] != lines_now(kind):
        raise Refused("the zips or the server changed since you were asked, so look again")
    begin(kind, ask["text"].split("\n")[5:-1] if kind == "test" else [])


def begin(kind, agreed=()):
    lock = open(lock_file, "a", encoding="utf-8")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise Refused("a run is already going") from None
    show(doing={"what": kind, "stage": "going" if kind == "finish" else "testing", "line": None, "since": stamp(now())})
    subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), "run", kind, str(lock.fileno())], pass_fds=(lock.fileno(),), cwd=hub, env={**os.environ, "HOME_HUB_DIR": hub, "PATCHES_ZIPS": "\n".join(agreed)}, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    print("started")


def undo():
    need_pair()
    if unfinished():
        show()
        raise Refused("the last run never finished, so finish that first")
    begin("undo")


def no():
    need_pair()
    gone(ask_file)
    if running() and read(asking_file) is not None:
        write(answer_file, "no\n")
        ends = time.monotonic() + 30
        while running() and time.monotonic() < ends:
            time.sleep(0.2)
    else:
        show()


def asked_now(text):
    found = {"before": "", "tip": "", "first": "", "last": "", "in": [], "left": [], "built": [], "outside": [], "data": 0}
    for line in text.decode("utf-8", "replace").split("\n"):
        key, _, value = line.partition("\t")
        value = plain(value)
        if key in ("in", "left", "built", "outside") and len(found[key]) < 60:
            found[key].append(value)
        elif key in ("before", "tip") and commit_shape.match(value):
            found[key] = value
        elif key in ("first", "last", "data") and re.fullmatch(r"\d{1,6}", value):
            found[key] = int(value)
    return found if found["before"] and found["tip"] else None


def last_step(lines):
    steps = [line for line in lines if step_shape.match(line)]
    return steps[-1] if steps else None


def ending(how, text):
    facts = dict(line.split("\t", 1) for line in (text or b"").decode("utf-8", "replace").split("\n") if "\t" in line)
    outcome, did = facts.get("outcome", ""), facts.get("did", "")
    numbers = {key: int(facts[key]) for key in ("first", "last") if re.fullmatch(r"\d{1,6}", facts.get(key, ""))}
    if outcome == "jarvis":
        return "out without jarvis" if did == "undo" else "in without jarvis", numbers
    return endings.get(outcome, "half" if unfinished() else how), numbers


def left_to_do(lines):
    todo = [found.group(1) or found.group(2) for found in (todo_shape.match(line) for line in lines) if found]
    if any(re.search(r"\.(?:service|timer|path)$", one) for one in todo):
        todo.append("sudo systemctl daemon-reload")
    return list(dict.fromkeys(todo))[:12]


def run(kind, lock):
    own_folder()
    os.set_inheritable(lock, False)
    for path in (ask_file, asking_file, answer_file, ended_file):
        gone(path)
    began = stamp(now())
    what = ["undo"] if kind == "undo" else ["apply", "--no-fix"]
    env = {**os.environ, "PATCHES_ASK": own, "PATCHES_FINISH": "yes" if kind == "finish" else "no"}
    stage, told, line = "testing", 0.0, None
    asked = None
    with open(out_file, "wb", opener=lambda path, flags: os.open(path, flags, 0o600)) as out:
        going = subprocess.Popen(["bash", os.path.join(hub, "host", "patches.sh"), *what], cwd=hub, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT)
    while True:
        ended = going.poll()
        lines = said()
        before = (stage, line)
        line = last_step(lines)
        waiting = read(asking_file) if ended is None else None
        if waiting is not None and asked is None:
            asked = asked_now(waiting)
            if asked is None:
                write(answer_file, "no\n")
            else:
                make_ask("take out" if kind == "undo" else "put in", answer_minutes, [asked["before"], asked["tip"]], {**asked, "sent": [] if kind == "undo" else sent(asked["in"])})
        stage = "asking" if waiting is not None and os.path.exists(ask_file) else "going" if asked is not None or kind == "finish" else "testing"
        if ended is not None:
            break
        if (stage, line) != before or time.monotonic() - told > 15:
            show(doing={"what": kind, "stage": stage, "line": line, "since": began})
            told = time.monotonic()
        time.sleep(float(os.environ.get("HOME_HUB_PHONE_LOOK", "2")))
    gone(ask_file)
    refused = read(answer_file)
    how = "no" if refused is not None and not refused.startswith(b"yes") else "late" if asked is not None and refused is None else "stopped"
    how, numbers = ending(how, read(ended_file))
    gone(asking_file)
    gone(answer_file)
    todo = left_to_do(lines) if how.startswith(("in", "out")) else []
    about = numbers if asked is None else {key: asked[key] for key in ("first", "last", "in")}
    write(last_file, json.dumps({"what": kind, "how": how, "at": stamp(now()), "about": about, "todo": todo, "said": lines[-most_said:]}))
    show()


def said():
    found = b""
    try:
        with open(out_file, "rb") as file:
            file.seek(0, os.SEEK_END)
            file.seek(max(0, file.tell() - 65536))
            found = file.read()
    except FileNotFoundError:
        pass
    return [one for one in (plain(line) for line in found.decode("utf-8", "replace").split("\n")) if one]


def code_of(key):
    digest = hashlib.sha256(key).hexdigest()[:12]
    return " ".join(digest[at : at + 4] for at in (0, 4, 8))


def pair():
    if not sys.stdin.isatty():
        raise Refused("pair needs your own terminal, so nothing was done")
    sent = read_json(offered, 4096)
    if sent is None:
        raise Refused("No phone has asked to be paired. On the phone: Jarvis, Inbox, Patches, Set up my fingerprint. Then run this again.")
    key = unpacked(sent.get("key"), 200)
    if len(key) != 91 or not key.startswith(point_start):
        raise Refused("What the phone sent isn't a key this takes, so nothing was done.")
    print("A phone asked to put patches in with its fingerprint. Its code is:")
    print()
    print("  " + code_of(key))
    print()
    print("Say yes only if your phone shows the same code, on a page you opened yourself at https://hub.home. From then on that phone's fingerprint or screen lock can put zips in and take them out.")
    if paired() is not None:
        print("It takes the place of the phone that's paired now.")
    print("The same code? [y/N] ", end="", flush=True)
    if sys.stdin.readline().strip() not in ("y", "Y"):
        raise Refused("Nothing was changed.")
    own_folder()
    gone(ask_file)
    body = base64.encodebytes(key).decode().replace("\n", "")
    write(key_file, "-----BEGIN PUBLIC KEY-----\n" + "\n".join(body[at : at + 64] for at in range(0, len(body), 64)) + "\n-----END PUBLIC KEY-----\n")
    write(facts_file, json.dumps({"at": stamp(now()), "code": code_of(key)}))
    gone(offered)
    show()
    print("Paired. To turn it off again: bash host/phone-patches.sh unpair")


def unpair():
    if running() and read(asking_file) is not None:
        write(answer_file, "no\n")
    for path in (key_file, facts_file, ask_file):
        gone(path)
    show()
    print("No phone can put patches in or take them out now.")


def main(asked):
    os.umask(0o077)
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
    alone = {"offer": offer, "undo": undo, "no": no, "pair": pair, "unpair": unpair}
    try:
        own_folder()
        if len(asked) == 1 and asked[0] in alone:
            alone[asked[0]]()
        elif len(asked) == 2 and asked[0] == "proof":
            proof(asked[1])
        elif len(asked) == 3 and asked[0] == "run" and asked[1] in ("test", "finish", "undo") and asked[2].isdigit():
            run(asked[1], int(asked[2]))
        else:
            print("Usage: bash host/phone-patches.sh [pair | unpair]", file=sys.stderr)
            return 2
    except Refused as why:
        print(why)
        return 65
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
