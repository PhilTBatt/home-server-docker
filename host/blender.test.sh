#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got:      $3"
  fi
}

service() {
  awk -v name="$2" '$0 == "  " name ":" {on=1; next} on && /^  [a-z]/ {on=0} on && /^[a-z]/ {on=0} on' <(sed -n '/^services:$/,/^networks:$/p' "$1")
}

block() {
  awk -v key="$1" '$0 == "    " key ":" {on=1; next} on && /^    [a-z]/ {on=0} on' <<< "$2" | sed 's/^ *//' | paste -sd '|'
}

value() {
  sed -n "s/^    $1: //p" <<< "$2" | paste -sd '|'
}

faults() {
  local file="$1" blender networks others
  blender=$(service "$file" blender)
  networks=$(sed -n '/^networks:$/,$p' "$file")
  [ -n "$blender" ] || { echo "there's no blender service"; return; }
  [ "$(value build "$blender")" = "./blender" ] || echo "it isn't built from its own folder"
  [ "$(grep -c -e '^    image:' -e '^    pull_policy:' <<< "$blender")" = 0 ] || echo "it names an image"
  [ "$(grep -c -e 'ports:' -e 'expose:' -e 'network_mode' <<< "$blender")" = 0 ] || echo "it publishes a port or leaves its network"
  [ "$(grep -c -e 'volumes:' -e 'volumes_from:' -e 'source:' -e 'configs:' -e 'secrets:' -e 'docker.sock' <<< "$blender")" = 0 ] || echo "it's given a folder or a file"
  [ "$(grep -c -e 'env_file:' -e 'environment:' <<< "$blender")" = 0 ] || echo "it's given settings"
  [ "$(grep -c -e 'devices:' -e 'gpus:' -e 'privileged' -e 'cap_add' -e 'group_add' -e 'pid:' -e 'ipc:' -e 'extra_hosts' -e 'dns:' -e 'links:' -e 'depends_on:' -e 'sysctls:' -e 'profiles:' -e 'command:' -e 'entrypoint:' <<< "$blender")" = 0 ] || echo "it has an extra right or setting"
  [ "$(value read_only "$blender")" = "true" ] || echo "its filesystem can be written"
  [ "$(block cap_drop "$blender")" = "- ALL" ] || echo "it keeps Linux capabilities"
  [ "$(block security_opt "$blender")" = "- no-new-privileges:true" ] || echo "it could gain privileges"
  [ "$(value user "$blender")" = '"1000:1000"' ] || echo "it doesn't run as an ordinary user"
  [ "$(value init "$blender")" = "true" ] || echo "it has no init to reap what a killed render leaves"
  grep -qE '^    mem_limit: (1g|[1-9][0-9]{0,2}m)$' <<< "$blender" || echo "its memory isn't limited to 1 GB at most"
  [ "$(value memswap_limit "$blender")" = "$(value mem_limit "$blender")" ] || echo "it may use swap past its memory limit"
  grep -qE '^    cpus: [12]$' <<< "$blender" || echo "it may use more than two processors"
  [ "$(value cpu_shares "$blender")" = "2" ] || echo "it isn't at the lowest priority"
  grep -qE '^    pids_limit: [1-9][0-9]{0,2}$' <<< "$blender" || echo "it has no limit on processes"
  grep -qxE -e '- /scratch:size=[1-9][0-9]{0,2}m,mode=0700,uid=1000,gid=1000,noexec,nosuid,nodev' <<< "$(block tmpfs "$blender")" || echo "its scratch folder isn't one small memory-only folder nothing can be run from"
  [ "$(block networks "$blender")" = "- pictures" ] || echo "it's on a network other than its own"
  [ "$(value restart "$blender")" = "unless-stopped" ] || echo "it doesn't come back as the others do"
  [ "$(grep -A1 '^    healthcheck:$' <<< "$blender" | tail -n 1)" = '      test: ["CMD", "python", "-I", "/app/server.py", "health"]' ] || echo "its healthcheck isn't its own script run directly"
  [ "$(awk '$0 == "  pictures:" {on=1; print; next} on && /^  [^ ]/ {exit} on' <<< "$networks" | paste -sd '|')" = "  pictures:|    internal: true|    driver_opts:|      com.docker.network.bridge.gateway_mode_ipv4: isolated" ] || echo "its network has a way out"
  others=$(awk '/^  [a-z]/ {name=$1} /^    networks:$/ {net=1; next} /^    [a-z]/ {net=0} net && /^      - pictures$/ {print name}' <(sed -n '/^services:$/,/^networks:$/p' "$file") | paste -sd ' ')
  [ "$others" = "api: blender:" ] || echo "its network is shared with more than the API"
}

compose="$repo/docker-compose.yaml"
check "Blender's service keeps every rule" "" "$(faults "$compose")"

broken() {
  cp "$compose" "$work/compose.yaml"
  python3 -I - "$work/compose.yaml" "$1" "$2" <<'PY'
import sys
path, old, new = sys.argv[1], sys.argv[2].replace("\\n", "\n"), sys.argv[3].replace("\\n", "\n")
text = open(path).read()
start = text.index("\n  blender:\n")
if old.startswith("@"):
    old = old[1:]
    start = 0
at = text.find(old, start)
if at < 0:
    sys.exit("nothing to break: " + old)
open(path, "w").write(text[:at] + new + text[at + len(old):])
PY
  faults "$work/compose.yaml"
}

with() {
  broken '    user: "1000:1000"\n' "    user: \"1000:1000\"\n$1"
}

check "an image line is caught" "it names an image" "$(with '    image: blender:latest\n')"
check "another build folder is caught" "it isn't built from its own folder" "$(broken '    build: ./blender\n' '    build: ./api\n')"
check "a published port is caught" "it publishes a port or leaves its network" "$(with '    ports:\n      - "8080:8080"\n')"
check "the server's own network is caught" "it publishes a port or leaves its network" "$(with '    network_mode: host\n')"
check "a mounted folder is caught" "it's given a folder or a file" "$(with '    volumes:\n      - ./api/data:/data\n')"
check "a settings file is caught" "it's given settings" "$(with '    env_file:\n      - ./api/.env\n')"
check "a setting is caught" "it's given settings" "$(with '    environment:\n      TOKEN: x\n')"
check "an added capability is caught" "it has an extra right or setting" "$(with '    cap_add:\n      - SYS_ADMIN\n')"
check "the graphics card is caught" "it has an extra right or setting" "$(with '    devices:\n      - /dev/dri:/dev/dri\n')"
check "a profile, which would leave it out of an ordinary start, is caught" "it has an extra right or setting" "$(with '    profiles:\n      - pictures\n')"
check "a writable filesystem is caught" "its filesystem can be written" "$(broken '    read_only: true\n' '    read_only: false\n')"
check "and so is the line gone" "its filesystem can be written" "$(broken '    read_only: true\n' '')"
check "kept capabilities are caught" "it keeps Linux capabilities" "$(broken '    cap_drop:\n      - ALL\n' '    cap_drop:\n      - NET_RAW\n')"
check "a way to gain privileges is caught" "it could gain privileges" "$(broken '      - no-new-privileges:true\n' '      - seccomp:unconfined\n')"
check "root is caught" "it doesn't run as an ordinary user" "$(broken '    user: "1000:1000"\n' '    user: root\n')"
check "root's group is caught" "it doesn't run as an ordinary user" "$(broken '    user: "1000:1000"\n' '    user: "1000:0"\n')"
check "no init is caught" "it has no init to reap what a killed render leaves" "$(broken '    init: true\n' '')"
check "no memory limit is caught, and with it the swap line that no longer matches" "its memory isn't limited to 1 GB at most|it may use swap past its memory limit" "$(broken '    mem_limit: 1g\n' '' | paste -sd '|')"
check "a bigger memory limit is caught" "its memory isn't limited to 1 GB at most" "$(broken '    mem_limit: 1g\n    memswap_limit: 1g\n' '    mem_limit: 4g\n    memswap_limit: 4g\n')"
check "swap past the limit is caught" "it may use swap past its memory limit" "$(broken '    memswap_limit: 1g\n' '    memswap_limit: 4g\n')"
check "no CPU limit is caught" "it may use more than two processors" "$(broken '    cpus: 2\n' '')"
check "and so is the whole server" "it may use more than two processors" "$(broken '    cpus: 2\n' '    cpus: 4\n')"
check "an ordinary priority is caught" "it isn't at the lowest priority" "$(broken '    cpu_shares: 2\n' '')"
check "no process limit is caught" "it has no limit on processes" "$(broken '    pids_limit: 96\n' '')"
check "a scratch folder things can be run from is caught" "its scratch folder isn't one small memory-only folder nothing can be run from" "$(broken ',noexec,nosuid,nodev' ',nosuid,nodev')"
check "a scratch folder with no size is caught" "its scratch folder isn't one small memory-only folder nothing can be run from" "$(broken '/scratch:size=96m,' '/scratch:')"
check "a second memory folder is caught" "its scratch folder isn't one small memory-only folder nothing can be run from" "$(broken '    tmpfs:\n' '    tmpfs:\n      - /tmp\n')"
check "the default network is caught" "it's on a network other than its own" "$(broken '      - pictures\n' '      - pictures\n      - default\n')"
check "no restart is caught" "it doesn't come back as the others do" "$(broken '    restart: unless-stopped\n' '')"
check "a healthcheck through a shell is caught" "its healthcheck isn't its own script run directly" "$(broken 'test: ["CMD", "python", "-I", "/app/server.py", "health"]' 'test: ["CMD-SHELL", "python /app/server.py health"]')"
check "a network that isn't internal is caught" "its network has a way out" "$(broken '  pictures:\n    internal: true\n' '  pictures:\n    internal: false\n')"
check "a network without the isolated gateway is caught" "its network has a way out" "$(broken '  pictures:\n    internal: true\n    driver_opts:\n      com.docker.network.bridge.gateway_mode_ipv4: isolated' '  pictures:\n    internal: true')"
check "another service on its network is caught" "its network is shared with more than the API" "$(broken '@    networks:\n      - speech\n' '    networks:\n      - speech\n      - pictures\n')"
check "the API off its network is caught" "its network is shared with more than the API" "$(broken '@      - evolver\n      - pictures\n' '      - evolver\n')"
check "no service at all is caught" "there's no blender service" "$(sed 's/^  blender:$/  blender-gone:/' "$compose" > "$work/compose.yaml"; faults "$work/compose.yaml")"

dockerfile="$repo/blender/Dockerfile"
wanted="$repo/blender/requirements.txt"
pinned='^[a-z0-9-]+==[0-9]+(\.[0-9]+)+( --hash=sha256:[0-9a-f]{64})+$'
check "the image is built once, from Python 3.13, which Blender's own package needs, pinned by its digest" "1|1" "$(grep -c '^FROM' "$dockerfile")|$(grep -cE '^FROM python:3\.13-slim-trixie@sha256:[0-9a-f]{64}$' "$dockerfile")"
check "it runs two commands while it's built: Debian's libraries, keeping no package list, and the packages in requirements.txt" "RUN apt-get update && apt-get install -y --no-install-recommends LIBRARIES&& rm -rf /var/lib/apt/lists/*|RUN pip install --no-cache-dir --no-deps --only-binary=:all: --require-hashes -r /tmp/requirements.txt" "$(grep '^RUN' "$dockerfile" | sed -E 's/(lib[a-z0-9-]+ )+/LIBRARIES/' | paste -sd '|')"
check "each package is one version with its hash, so nothing else can arrive under its name" "bpy numpy|" "$(sed 's/==.*//' "$wanted" | paste -sd ' ')|$(grep -vE "$pinned" "$wanted")"
check "one with no hash would be caught" "bpy==5.2.6" "$(sed 's/ --hash.*//' "$wanted" | grep -vE "$pinned" | head -n 1)"
check "it copies in the list of packages and its three scripts, and nothing else" "COPY requirements.txt /tmp/requirements.txt|COPY server.py picture.py shape.py ./" "$(grep -iE '^(COPY|ADD)' "$dockerfile" | paste -sd '|')"
check "it runs as an ordinary user, with the script as its command and no shell" 'USER 1000:1000|CMD ["python", "-I", "/app/server.py"]' "$(grep -iE '^(USER|CMD|ENTRYPOINT|SHELL|ENV|ARG|VOLUME|EXPOSE)' "$dockerfile" | paste -sd '|')"
check "the folder holds the Dockerfile, its ignore file, the list of packages and the scripts, so nothing else can reach the image" ".dockerignore Dockerfile picture.py requirements.txt server.py shape.py" "$(git -C "$repo" ls-files --cached --others --exclude-standard blender | sed 's|^blender/||' | LC_ALL=C sort | paste -sd ' ')"

strays() {
  python3 -I -B - "$1" "$2" <<'PY'
import ast
import sys

name, path = sys.argv[1:3]
brings = {
    "server": "http.server json os re select shutil signal socket subprocess sys tempfile threading time urllib.parse urllib.request",
    "picture": "bpy math mathutils numpy os shape sys",
    "shape": "json math numpy re",
}[name].split()
tree = ast.parse(open(path, encoding="utf-8").read())


def dotted(node):
    if isinstance(node, ast.Attribute):
        return f"{dotted(node.value)}.{node.attr}"
    return node.id if isinstance(node, ast.Name) else "?"


for node in ast.walk(tree):
    if isinstance(node, (ast.Import, ast.ImportFrom)):
        for one in [node.module or "."] if isinstance(node, ast.ImportFrom) else [each.name for each in node.names]:
            if one not in brings:
                print(f"it imports {one}")
    elif isinstance(node, ast.Name) and node.id in ("eval", "exec", "compile", "__import__", "globals", "vars", "breakpoint"):
        print(f"it uses {node.id}")
    elif isinstance(node, ast.keyword) and node.arg in ("shell", "executable", "preexec_fn"):
        print(f"it passes {node.arg}")
    elif isinstance(node, ast.Attribute):
        said = dotted(node)
        if node.attr in ("system", "popen", "fork", "posix_spawn", "load_pickle", "libraries") or node.attr.startswith(("execv", "execl", "spawn")):
            print(f"it uses {said}")
        if said.startswith("subprocess.") and said not in ("subprocess.Popen", "subprocess.DEVNULL", "subprocess.PIPE", "subprocess.STDOUT", "subprocess.TimeoutExpired"):
            print(f"it uses {said}")
        if said.startswith("bpy.ops.") and said.count(".") == 3 and said not in ("bpy.ops.wm.read_factory_settings", "bpy.ops.render.render"):
            print(f"it uses {said}")
    elif isinstance(node, ast.Constant) and isinstance(node.value, str):
        if "://" in node.value and (name, node.value) != ("server", "http://127.0.0.1:"):
            print(f"it names {node.value}")
        if ".blend" in node.value or "/bin/sh" in node.value:
            print(f"it names {node.value}")
PY
}

for one in server picture shape; do
  check "$one.py brings in only what it needs, never evaluates text, starts a shell, opens a Blender file or names an address but its own" "" "$(strays "$one" "$repo/blender/$one.py" 2>&1)"
done
slipped() {
  { cat "$repo/blender/$1.py"; printf '%s\n' "$2"; } > "$work/slipped.py"
  strays "$1" "$work/slipped.py" 2>&1
}
check "evaluating text is caught" "it uses eval" "$(slipped shape 'eval("1")')"
check "running text is caught" "it uses exec" "$(slipped picture 'exec("x = 1")')"
check "a shell is caught" "it passes shell" "$(slipped server 'subprocess.Popen("ls", shell=True)')"
check "the other way to a shell is caught" "it uses os.system" "$(slipped picture 'os.system("ls")')"
check "another way to start a program is caught" "it uses subprocess.run" "$(slipped server 'subprocess.run(["ls"])')"
check "opening a Blender file, which can hold scripts, is caught" "it uses bpy.ops.wm.open_mainfile" "$(slipped picture 'bpy.ops.wm.open_mainfile(filepath="x")')"
check "taking things out of one is caught" "it uses bpy.data.libraries" "$(slipped picture 'bpy.data.libraries.load("x")')"
check "another address is caught" "it names https://example.com" "$(slipped server 'urllib.request.urlopen("https://example.com")')"
check "another module is caught" "it imports pickle" "$(slipped shape 'import pickle')"

asker="$repo/api/src/modules/renders/blender.ts"
there() {
  python3 -I -B - "$repo/blender/server.py" "$asker" "$compose" "$repo/blender/shape.py" <<'PY'
import importlib.util
import re
import sys

spec = importlib.util.spec_from_file_location("server", sys.argv[1])
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)
asker, compose, shape = (open(path, encoding="utf-8").read() for path in sys.argv[2:5])


def table(name):
    words = re.search(rf"^export const {name}\b.* = \{{ still: ([^,]+), turn: ([^}}]+) \}};$", asker, re.M)
    return dict(zip(("still", "turn"), (eval(one.replace("_", "")) for one in words.groups())))


def number(name):
    return int(re.search(rf"^export const {name} = ([0-9_]+);$", asker, re.M)[1].replace("_", ""))


words = re.search(r"^export const blenderFailures = \[(.*)\] as const;$", asker, re.M)[1]
scratch = int(re.search(r"^  blender:\n(?:    .*\n|      .*\n)*?      - /scratch:size=(\d+)m", compose, re.M)[1]) * 1024 * 1024
print(f'export const blenderUrl = "http://blender:{server.PORT}";' in asker)
print(table("renderFrames") == server.FRAMES)
print(all(server.SECONDS[kind] * 1000 + 30_000 <= most for kind, most in table("renderWaitMs").items()))
print(all(server.OUT_BYTES[kind] <= most for kind, most in table("mostRenderBytes").items()))
print(all(f'"{one}"' in words for one in (*server.REFUSALS, "busy", "no room", "too big", "too slow", "render failed")))
print(number("mostModelTriangles") == int(re.search(r"^MOST_TRIANGLES = ([0-9_]+)$", shape, re.M)[1].replace("_", "")))
print(server.BODY_BYTES + max(server.OUT_BYTES.values()) <= scratch)
print(server.COMMAND[1:] == ["-I", sys.argv[1].replace("server.py", "picture.py")])
PY
}
check "the API and the container agree: the address, the frames, how long is too long, how big is too big, each word for what went wrong and how detailed a model may be; its scratch folder holds the biggest model and film; and it's picture.py it runs" "True True True True True True True True" "$(there 2>&1 | paste -sd ' ')"
check "the wall's security page counts its network among the isolated ones" "1" "$(grep -c '^export const isolatedNetworks = \[.*"pictures".*\];$' "$repo/api/src/modules/wall/security.ts")"

told() {
  local name expected got finished=no
  while IFS=$'\t' read -r name expected got; do
    if [ "$name" = "that's all" ]; then finished=yes; continue; fi
    check "$name" "$expected" "$got"
  done < "$1"
  check "$2 ran to the end" "yes" "$finished"
  [ "$finished" = yes ] || tail -n 5 "$1.errors"
}

mkdir "$work/scratch"
cat > "$work/pretend.py" <<'PY'
import json
import os
import subprocess
import sys
import time

folder, kind, colour = sys.argv[1:4]
with open("model", "rb") as file:
    model = file.read()
asked = json.loads(model)
notes = asked["notes"]
facts = {"here": os.getcwd(), "folder": folder, "kind": kind, "colour": colour, "model": model.decode(), "env": [one.partition("=")[::2] for one in open("/proc/self/environ").read().split("\0") if one], "stdin": os.readlink("/proc/self/fd/0"), "leads": os.getsid(0) == os.getpid(), "first": int(open("/proc/self/oom_score_adj").read()), "pids": [os.getpid()]}
if asked.get("helper"):
    facts["pids"].append(subprocess.Popen([sys.executable, "-I", "-c", "import time; time.sleep(60)"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).pid)
with open(notes + ".new", "w") as file:
    json.dump(facts, file)
os.replace(notes + ".new", notes)
for line in asked.get("says", []):
    print(line, flush=True)
if "waits" in asked:
    until = time.monotonic() + 20
    while not os.path.exists(asked["waits"]) and time.monotonic() < until:
        time.sleep(0.02)
if "out" in asked:
    with open("out.jpg" if kind == "still" else "out.mp4", "wb") as file:
        file.write(b"x" * asked["out"])
sys.exit(asked.get("exit", 0))
PY

HUB_SECRET=mine PYTHONPATH=/nowhere python3 -I -B - "$repo/blender/server.py" "$work" > "$work/behaved" 2> "$work/behaved.errors" <<'PY'
import contextlib
import http.client
import importlib.util
import json
import os
import socket
import sys
import threading
import time

path, work = sys.argv[1:3]
spec = importlib.util.spec_from_file_location("server", path)
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)
scratch, notes, go = (os.path.join(work, name) for name in ("scratch", "notes", "go"))
room = [server.ROOM_KB]
seconds = {"still": 15, "turn": 15}
maker = server.Maker([sys.executable, "-I", os.path.join(work, "pretend.py")], scratch, seconds, lambda: room[0])
hub = server.Server(("127.0.0.1", 0), maker)
port = hub.server_address[1]
threading.Thread(target=hub.serve_forever, daemon=True).start()


def check(name, expected, got):
    print(name, str(expected).replace("\n", "\\n"), str(got).replace("\n", "\\n"), sep="\t", flush=True)


def ask(method, at, body=None, headers=None):
    line = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    try:
        line.request(method, at, body, headers or {})
        reply = line.getresponse()
        return reply.status, reply.getheader("content-type"), reply.read()
    finally:
        line.close()


def model(**asked):
    return json.dumps({"notes": notes, **asked}).encode()


def render(query="kind=still&colour=ff8800", **asked):
    status, kind, body = ask("POST", f"/render?{query}", model(**asked))
    if status in (200, 422):
        until(lambda: not progress()["busy"])
    return (status, kind, len(body)) if status == 200 else (status, *(one.strip() for one in json.loads(body).values()))


def raw(text):
    line = socket.create_connection(("127.0.0.1", port), timeout=20)
    line.sendall(text)
    return line


def answered(text):
    with raw(text) as line:
        line.shutdown(socket.SHUT_WR)
        said = b""
        with contextlib.suppress(ConnectionResetError):
            while piece := line.recv(65536):
                said += piece
    return said.split(b" ")[1].decode() if said else "nothing"


def until(true, most=8):
    end = time.monotonic() + most
    while time.monotonic() < end:
        if true():
            return True
        time.sleep(0.02)
    return False


def facts():
    with open(notes) as file:
        return json.load(file)


def alive(pid):
    try:
        with open(f"/proc/{pid}/stat") as file:
            return file.read().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return False


def clear():
    for name in (notes, go):
        with contextlib.suppress(FileNotFoundError):
            os.unlink(name)


def progress():
    return json.loads(ask("GET", "/progress")[2])


idle = {"busy": False, "done": 0, "of": 0}
check("it says it's well", (200, "application/json", b'{"ok": true}'), ask("GET", "/health"))
check("and, with nothing going, that it's idle", idle, progress())
check("there's no other page", [404, 404, 404], [ask("GET", at)[0] for at in ("/", "/render?kind=still", "/health/../app/server.py")])

clear()
check("a picture comes back whole, as a JPEG", (200, "image/jpeg", 5000), render(out=5000))
seen = facts()
check("the renderer is given its own folder, the kind and the colour, and works in that folder", (True, True, "still", "ff8800"), (seen["here"] == seen["folder"], seen["folder"].startswith(scratch + "/render-"), seen["kind"], seen["colour"]))
check("with the model exactly as it was sent", model(out=5000).decode(), seen["model"])
check("nothing of the server's own settings reaches it: only where programs are, the language, and its own folder as its home", [("BLENDER_USER_RESOURCES", "its folder"), ("HOME", "its folder"), ("LANG", "C.UTF-8"), ("PATH", "/usr/local/bin:/usr/bin:/bin"), ("TMPDIR", "its folder"), ("XDG_CACHE_HOME", "its folder"), ("XDG_CONFIG_HOME", "its folder")], sorted((name, "its folder" if value == seen["folder"] else value) for name, value in seen["env"]))
check("it can't read what the server reads, leads its own group so all of it can be stopped, and is the first to go if memory runs out", ("/dev/null", True, 1000), (seen["stdin"], seen["leads"], seen["first"]))
check("nothing is left in the scratch folder", [], os.listdir(scratch))
check("no colour is fine, and the renderer is told so", ((200, "image/jpeg", 9), ""), (render("kind=still", out=9), facts()["colour"]))

clear()
got = []
going = threading.Thread(target=lambda: got.append(render("kind=turn&colour=00ff00", says=["hub done 5", "hub done x", "hub done 99999999999999999999x"], waits=go, out=7000)))
going.start()
check("while a film's being made it says how many frames are done", (True, {"busy": True, "done": 5, "of": 72}), (until(lambda: progress()["done"] == 5), progress()))
check("a second one is turned away as busy", (429, "busy", ""), render(out=1))
check("and that doesn't disturb the first", {"busy": True, "done": 5, "of": 72}, progress())
open(go, "w").close()
going.join(20)
check("the film comes back whole, as an MP4", [(200, "video/mp4", 7000)], got)
check("and then it's idle", idle, progress())
clear()
going = threading.Thread(target=lambda: got.append(render(says=["hub done 400"], waits=go, out=1)))
going.start()
check("it never says more are done than there are", (True, 1), (until(lambda: progress()["done"] > 0), progress()["done"]))
open(go, "w").close()
going.join(20)

clear()
room[0] = server.ROOM_KB - 1
check("with too little memory free it says there's no room, and starts nothing", ((503, "no room", ""), False), (render(out=1), os.path.exists(notes)))
room[0] = None
check("nor when it can't tell how much is free", ((503, "no room", ""), False), (render(out=1), os.path.exists(notes)))
room[0] = server.ROOM_KB
check("and the next one goes ahead once there is", (200, "image/jpeg", 1), render(out=1))
check("what's free is read from the kernel's own file", True, type(server.free_kb()) is int and server.free_kb() > 0)
said = []
for text in ("MemTotal: 9 kB\nMemAvailable:   1234 kB\n", "MemTotal: 9 kB\n", "MemAvailable: lots\n", "MemAvailable:\n"):
    with open(os.path.join(work, "meminfo"), "w") as file:
        file.write(text)
    said.append(server.free_kb(os.path.join(work, "meminfo")))
check("and with that missing or odd it doesn't know", [1234, None, None, None, None], [*said, server.free_kb(os.path.join(work, "nothing"))])

clear()
head = "POST /render?kind=still HTTP/1.1\r\nhost: blender\r\n"
check("a model that's too big is refused from its length alone", ("413", False, idle), (answered(f"{head}content-length: {server.BODY_BYTES + 1}\r\n\r\n".encode()), os.path.exists(notes), progress()))
for query, status in (("kind=still", 413), ("kind=film", 400)):
    check("one refused before it's read is read first and dropped, so whoever sent it hears why", status, ask("POST", f"/render?{query}", bytes(server.BODY_BYTES + 1))[0])
check("one with no length, an empty one, or a length that isn't a plain number is refused", ["400"] * 6, [answered(f"{head}{line}\r\n".encode()) for line in ("", "content-length: 0\r\n", "content-length: -5\r\n", "content-length: 1_0\r\n", "content-length: 9999999999999\r\n", "content-length: 5\r\ntransfer-encoding: chunked\r\n")])
bad = ["", "kind=", "kind=film", "kind=still&kind=turn", "kind=still&colour=", "kind=still&colour=red", "kind=still&colour=FF8800", "kind=still&colour=%23ff8800", "kind=still&colour=ff88001", "kind=still&colour=ff8800%0A", "kind=still&size=9", "kind=still&", "colour=ff8800", "kind=../still"]
check("an ask that isn't a known kind, or has an odd colour or anything else in it, is refused", [(400, "bad request", "")] * len(bad), [render(query, out=1) for query in bad])
check("and so is one for another page", 400, ask("POST", "/other?kind=still", model(out=1))[0])
check("none of those started the renderer", False, os.path.exists(notes))

check("a model the renderer won't take is refused in its words", [(422, "bad model", ""), (422, "too detailed", "")], [render(says=[f"hub refused {why}"], exit=3) for why in ("bad model", "too detailed")])
check("but only in the two it has", (422, "render failed", ""), render(says=["hub refused <b>hello</b>"], exit=3))
check("a renderer that fails has failed, whatever it left, with what it said last in plain letters", (422, "render failed", "one\ntwo  [0m  end"), render(says=["one", "two \x1b[0m\u202e end"], exit=1, out=50))
check("and not more than the last of it", (422, server.LOG_BYTES, "9" * server.LOG_BYTES), (lambda one: (one[0], len(one[2]), one[2]))(render(says=["8" * 900, "9" * 900], exit=1)))
check("one that ends well and makes nothing has failed", (422, "render failed", ""), render())
check("and one that makes an empty file", (422, "render failed", ""), render(out=0))
server.OUT_BYTES = {"still": 1000, "turn": 2000}
check("a picture that's bigger than it may be isn't sent, and one that's just as big as it may be is", ((422, "render failed", ""), (200, "image/jpeg", 1000), (200, "video/mp4", 2000), (422, "render failed", "")), (render(out=1001), render(out=1000), render("kind=turn", out=2000), render("kind=turn", out=2001)))
check("nothing any of those left is in the scratch folder", [], os.listdir(scratch))

check("one that's asked for the moment the last is answered isn't turned away as busy", [200] * 20, [ask("POST", "/render?kind=still", model(out=1))[0] for _ in range(20)])

clear()
render(helper=True, out=1)
check("whatever a finished render left running is stopped", False, any(not until(lambda: not alive(pid), 3) for pid in facts()["pids"]))
clear()
seconds["still"] = 1
began = time.monotonic()
check("one that takes too long is stopped, and says so", ((422, "too slow", "so far"), True), (render(says=["so far"], helper=True, waits=go), time.monotonic() - began < 6))
check("with everything it started, and its folder", (2, False, []), (len(facts()["pids"]), any(not until(lambda: not alive(pid), 3) for pid in facts()["pids"]), os.listdir(scratch)))
seconds["still"] = 15

clear()
body = model(helper=True, waits=go)
line = raw(f"{head}content-length: {len(body)}\r\n\r\n".encode() + body)
started = until(lambda: os.path.exists(notes))
pids = facts()["pids"]
check("one that's going", (True, True, True), (started, all(alive(pid) for pid in pids), progress()["busy"]))
line.close()
check("is stopped when whoever asked hangs up, with everything it started, its folder and its turn", (True, True, True), (until(lambda: not any(alive(pid) for pid in pids), 4), until(lambda: not os.listdir(scratch), 4), until(lambda: progress() == idle, 4)))

clear()
made, makes = [], maker.make
maker.make = lambda *given: made.append(given) or makes(*given)
line = raw(f"{head}content-length: 5000\r\n\r\n".encode() + b"half a model")
check("one that's still being sent holds the turn", (True, 1), (until(lambda: progress()["busy"]), len(os.listdir(scratch))))
line.close()
check("and if it's cut off half way nothing is started or left", (True, [], []), (until(lambda: progress() == idle, 4), os.listdir(scratch), made))
maker.command = ["/nowhere/python"]
with contextlib.suppress(http.client.HTTPException, OSError):
    render(out=1)
check("a renderer that isn't there gives the turn back too", (idle, []), (progress(), os.listdir(scratch)))
maker.command = [sys.executable, "-I", os.path.join(work, "pretend.py")]
check("and after all of that it still makes one", (200, "image/jpeg", 3), render(out=3))
print("that's all")
PY
told "$work/behaved" "the container's own server"

python3 -I -B - "$repo/blender/server.py" "$work" > "$work/begun" 2> "$work/begun.errors" <<'PY'
import os
import socket
import subprocess
import sys
import time

path, work = sys.argv[1:3]
with socket.socket() as free:
    free.bind(("127.0.0.1", 0))
    port = free.getsockname()[1]
scratch = os.path.join(work, "left")
os.makedirs(os.path.join(scratch, "render-old", "deep"))
with open(path, encoding="utf-8") as file:
    text = file.read()
moved = text.replace("\nPORT = 8080\n", f"\nPORT = {port}\n").replace('\nSCRATCH = "/scratch"\n', f"\nSCRATCH = {scratch!r}\n")
copy = os.path.join(work, "moved.py")
with open(copy, "w", encoding="utf-8") as file:
    file.write(moved)
run = [sys.executable, "-I", "-B", copy]
proxied = {"PATH": "/usr/bin:/bin", "http_proxy": "http://127.0.0.1:9", "HTTP_PROXY": "http://127.0.0.1:9"}


def health():
    return subprocess.run([*run, "health"], env=proxied, capture_output=True, timeout=10).returncode


print("the port and the folder are named once each", 2, sum(text.count(one) for one in ("\nPORT = 8080\n", '\nSCRATCH = "/scratch"\n')), sep="\t")
print("the healthcheck fails with nothing there", 1, health(), sep="\t")
going = subprocess.Popen(run, env=proxied)
well = 1
for _ in range(40):
    well = health()
    if well == 0:
        break
    time.sleep(0.05)
print("and passes once it's started, whatever proxy is set", 0, well, sep="\t")
print("what a render that was cut off left is cleared as it starts", [], os.listdir(scratch), sep="\t")
going.kill()
going.wait()
print("that's all")
PY
told "$work/begun" "starting the container's own server"

cat > "$work/shapes.py" <<'PY'
import contextlib
import io
import json
import math
import os
import struct
import sys
import tempfile

sys.path.insert(0, sys.argv[1])

import numpy as np

import picture
import shape


def check(name, expected, got):
    print(name, expected, got, sep="\t")


def stl(triangles, count=None):
    return bytes(80) + struct.pack("<I", len(triangles) if count is None else count) + b"".join(struct.pack("<12fH", 0, 0, 0, *(at for corner in one for at in corner), 0) for one in triangles)


def mesh(points, joined, parts=(), more=None):
    head = json.dumps({"vertices": len(points), "triangles": len(joined) // 3, "parts": list(parts), **(more or {})}).encode()
    return b"HHM1" + struct.pack("<I", len(head)) + head + np.array(points, "<f4").tobytes() + np.array(joined, "<u4").tobytes()


def why(data):
    try:
        shape.read(data)
        return "fine"
    except shape.Refused as refused:
        return str(refused)


corners = [(10, 10, 5), (14, 10, 5), (10, 13, 5), (10, 10, 17)]
joined = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]
faces = [[corners[at] for at in joined[first : first + 3]] for first in range(0, 12, 3)]
own = [{"first": 0, "count": 6, "colour": "#FF0000"}, {"first": 6, "count": 6, "colour": "00ff00"}]
for name, data in (("an STL", stl(faces)), ("the hub's own kind", mesh(corners, joined, own))):
    points, order, parts = shape.read(data)
    low, high = points.min(axis=0), points.max(axis=0)
    check(f"{name} is read, its shared corners joined, and it's stood in the middle of the floor at one size", (4, 12, [0.0, 0.0, 0.0], 2.0), (len(points), len(order), [round(float(at), 4) + 0 for at in (low[0] + high[0], low[1] + high[1], low[2])], round(float(np.linalg.norm(high - low)), 4)))
    check(f"{name} keeps its shape", sorted(round(math.dist(one[0], one[1]) * 2 / 13, 3) for one in faces), sorted(round(float(np.linalg.norm(points[order[at]] - points[order[at + 1]])), 3) for at in range(0, 12, 3)))
check("an STL is one part with no colour, and the hub's own keeps each part's", ([(None, 0, 4)], [("ff0000", 0, 2), ("00ff00", 2, 2)]), (shape.read(stl(faces))[2], shape.read(mesh(corners, joined, own))[2]))
check("a colour that isn't one is none", [(None, 0, 4)] * 4, [shape.read(mesh(corners, joined, [{"first": 0, "count": 12, "colour": colour}]))[2][0] for colour in ("red", 5, None, "ff00zz")])

whole = stl(faces)
check("an STL that's empty, short, long, written as text or says it has none is refused", ["bad model"] * 6, [why(data) for data in (b"", whole[:83], whole[:-1], whole + b"x", b"solid hook\n" * 40, stl([]))])
check("one that says it holds more than it does is refused", ["bad model"] * 2, [why(stl(faces, count)) for count in (5, 2**32 - 1)])
good = mesh(corners, joined, own)
check("the hub's own kind is refused if it's cut short or longer than it says", ["bad model"] * 4, [why(data) for data in (good[:-1], good + b"x", good[:6], b"HHM1" + struct.pack("<I", 2**31) + good[8:])])
check("or if its heading isn't what it should be", ["bad model"] * 4, [why(b"HHM1" + struct.pack("<I", len(head)) + head) for head in (b"{", b"[]", b"[" * 200000, b"\xff\xfe")])
check("or its heading is over a million letters long", "bad model", why(mesh(corners, joined, own, {"more": "x" * 1_000_000})))
check("or it has one triangle and says so with a yes, or has none", ["bad model"] * 2, [why(mesh(corners, joined[:3], [], {"triangles": True})), why(mesh(corners, []))])
check("or has odd counts", ["bad model"] * 7, [why(mesh(corners, joined, own, more)) for more in ({"vertices": -4}, {"vertices": "4"}, {"vertices": 4.0}, {"triangles": True}, {"triangles": 0}, {"vertices": 10**12}, {"parts": {}})])
check("or a corner that isn't there", "bad model", why(mesh(corners, [*joined[:-1], 4])))
check("or a part outside the model, or one that cuts a triangle", ["bad model"] * 7, [why(mesh(corners, joined, [part])) for part in ({"first": 0, "count": 15}, {"first": 12, "count": 3}, {"first": -3, "count": 3}, {"first": 1, "count": 3}, {"first": 0, "count": 4}, {"first": 0}, "all of it")])
check("a corner that isn't a number, or one endlessly far away, is refused", ["bad model"] * 4, [why(make([(bad, 0, 0), *corners[1:]])) for bad in (math.nan, math.inf) for make in (lambda points: mesh(points, joined), lambda points: stl([[points[at] for at in joined[first : first + 3]] for first in range(0, 12, 3)]))])
check("even when no triangle uses it", "bad model", why(mesh([*corners, (math.nan, 0, 0)], joined)))
check("and so is a model with no size", "bad model", why(mesh([(1, 1, 1)] * 4, joined)))
check("a corner no triangle uses doesn't count towards its size", 2.0, round(float(np.linalg.norm(np.ptp(shape.read(mesh([*corners, (9999, 0, 0)], joined))[0][:4], axis=0))), 4))
most, shape.MOST_TRIANGLES = shape.MOST_TRIANGLES, 3
check("one with too many triangles is refused as too detailed, both kinds", ["too detailed"] * 2, [why(whole), why(good)])
shape.MOST_TRIANGLES = 4
check("and one with just as many as it may have isn't", ["fine"] * 2, [why(whole), why(good)])
shape.MOST_TRIANGLES = most

check("one colour paints it all: the one asked for, or its own, or plain", [(["112233"], [0, 0]), (["aa0000"], [0, 0]), ([shape.PLAIN], [0, 0])], [(colours, which.tolist()) for colours, which in (shape.paint([("aa0000", 0, 2)], 2, "112233"), shape.paint([("aa0000", 0, 2)], 2, ""), shape.paint([(None, 0, 2)], 2, ""))])
colours, which = shape.paint([("bb0000", 1, 1), ("aa0000", 2, 1), (None, 3, 1)], 5, "112233")
check("one with colours of its own keeps them, with the rest plain", [shape.PLAIN, "bb0000", "aa0000", shape.PLAIN, shape.PLAIN], [colours[one] for one in which.tolist()])
check("colours are turned into light the way screens do it", [[0.0, 1.0, 0.2159, 1.0]], [[round(one, 4) for one in shape.linear("00ff80")]])

half = picture.SENSOR / 2 / picture.LENS
seen = []
for name, box in (("tall", (0.1, 0.1, 2)), ("flat", (1.4, 1.4, 0.02)), ("long", (2, 0.1, 0.1))):
    points = np.array([((x - 0.5) * box[0], (y - 0.5) * box[1], z * box[2]) for x in (0, 1) for y in (0, 1) for z in (0, 1)])
    for given, high in ((points, half * 0.75), (shape.swept(points), half)):
        spot, x, y = shape.framed(given, *picture.VIEW, half, high)
        back = spot / np.linalg.norm(spot)
        right = np.array([-math.sin(picture.VIEW[0]), math.cos(picture.VIEW[0]), 0])
        up = np.cross(back, right)
        for turn in np.linspace(0, 2 * math.pi, 24) if given is not points else (0,):
            turned = points @ np.array([[math.cos(turn), math.sin(turn), 0], [-math.sin(turn), math.cos(turn), 0], [0, 0, 1]])
            depth = np.linalg.norm(spot) - turned @ back
            across, tall = np.abs(turned @ right / depth - x) / half, np.abs(turned @ up / depth - y) / high
            seen.append((depth.min() > 0, max(across.max(), tall.max())))
check("the whole of it is in the picture, whatever its shape, and all the way round in a film, with a little room at the edge", (True, True), (all(ahead for ahead, _ in seen), bool(max(far for _, far in seen) < 0.95)))
check("and a picture is filled by it", True, all(seen[at][1] > 0.7 for at in (0, 25, 50)))

with tempfile.TemporaryDirectory() as folder:
    with open(os.path.join(folder, "model"), "wb") as file:
        file.write(whole[:-1])
    said = io.StringIO()
    with contextlib.redirect_stdout(said):
        code = picture.main(folder, "still", "")
    check("a model that won't do is refused before Blender is loaded, in words the server knows, and isn't left there", (3, "hub refused bad model", [], False), (code, said.getvalue().strip(), os.listdir(folder), "bpy" in sys.modules))
print("that's all")
PY

image=${BLENDER_IMAGE:-docker-blender}
if python3 -I -c 'import numpy' 2> /dev/null; then
  python3 -I -B "$work/shapes.py" "$repo/blender" > "$work/shaped" 2> "$work/shaped.errors"
  told "$work/shaped" "reading models"
elif command -v docker > /dev/null 2>&1 && docker image inspect "$image" > /dev/null 2>&1; then
  docker run --rm -i --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 512m --tmpfs /tmp:size=32m -v "$repo/blender:/given:ro" "$image" python -I -B - /given < "$work/shapes.py" > "$work/shaped" 2> "$work/shaped.errors"
  told "$work/shaped" "reading models, in Blender's own image"
else
  echo "SKIPPED: how models are read and framed (blender/shape.py) wasn't checked, as this Python has no numpy and Blender's image isn't built here yet. Once it is, run this again."
fi

if command -v docker > /dev/null 2>&1 && docker image inspect "$image" > /dev/null 2>&1; then
  cat > "$work/drawn.py" <<'PY'
import os
import struct
import sys
import tempfile

sys.path.insert(0, "/given")
import picture

picture.SIZES, picture.FRAMES = {"still": (64, 48, 1), "turn": (64, 64, 1)}, 2
kind = sys.argv[1]
corners = ((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1))
faces = ((0, 2, 1), (0, 1, 3), (1, 2, 3), (0, 3, 2))
with tempfile.TemporaryDirectory() as folder:
    with open(os.path.join(folder, "model"), "wb") as file:
        file.write(bytes(80) + struct.pack("<I", 4) + b"".join(struct.pack("<12fH", 0, 0, 0, *(at for one in face for at in corners[one]), 0) for face in faces))
    code = picture.main(folder, kind, "ff8800")
    with open(os.path.join(folder, {"still": "out.jpg", "turn": "out.mp4"}[kind]), "rb") as file:
        head = file.read(12)
print("drawn", kind, code, head[:3].hex() if kind == "still" else head[4:8].decode("latin-1"))
PY
  for kind in still turn; do
    drawn=$(docker run --rm -i --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --tmpfs /tmp:size=64m -v "$repo/blender:/given:ro" "$image" python -I -B - "$kind" < "$work/drawn.py" 2>&1)
    check "Blender itself still draws a small one ($kind)" "drawn $kind 0 $([ "$kind" = still ] && echo ffd8ff || echo ftyp)" "$(grep '^drawn ' <<< "$drawn")"
  done
else
  echo "SKIPPED: a small picture and film from Blender itself, as its image isn't built here yet."
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
