import hashlib, json, os, re, stat, sys, time, zipfile

most_bytes = 8 * 1024 * 1024
most_facts = 4096
spare_bytes = 1024 * 1024 * 1024
most_lines = 300
file_ok = re.compile(r"batch-[a-z0-9][a-z0-9-]{0,59}\.zip")
chat_ok = re.compile(r"[ -~]{3,80}")


def say(how, why):
    print(f"{how}\t{why}")
    sys.exit(0)


def read(path, most):
    handle = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(handle, "rb") as file:
        facts = os.fstat(handle)
        if not stat.S_ISREG(facts.st_mode) or facts.st_size > most:
            raise ValueError
        given = file.read(most + 1)
    if len(given) > most:
        raise ValueError
    return given


def write_new(path, given):
    handle = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(handle, "wb") as out:
        out.write(given)
        out.flush()
        os.fsync(handle)


def fetch(folder, sha, work):
    try:
        facts = json.loads(read(os.path.join(folder, sha + ".json"), most_facts))
        file, chat = facts["file"], facts["chat"]
        if type(file) is not str or type(chat) is not str or not file_ok.fullmatch(file) or not chat_ok.fullmatch(chat):
            raise ValueError
    except (OSError, ValueError, KeyError, TypeError):
        say("nameless", "it came without a name")
    try:
        given = read(os.path.join(folder, sha + ".zip"), most_bytes)
    except (OSError, ValueError):
        say("refused\t" + file + "\t" + chat, "it isn't a plain file, or it's too big")
    if hashlib.sha256(given).hexdigest() != sha:
        say("refused\t" + file + "\t" + chat, "it isn't the file that was sent")
    write_new(os.path.join(work, "zip"), given)
    say("fetched\t" + file + "\t" + chat, sha)


def batch_name(path):
    try:
        with zipfile.ZipFile(path) as archive:
            facts = archive.getinfo("batch.json")
            if facts.file_size > 1024 * 1024:
                return None
            return json.loads(archive.read(facts)).get("name")
    except Exception:
        return None


def add_line(path, line):
    try:
        kept = read(path, 1024 * 1024).decode("utf-8", "replace").splitlines()
    except FileNotFoundError:
        kept = []
    new = path + ".new"
    if os.path.lexists(new):
        os.remove(new)
    write_new(new, ("\n".join([one for one in kept if one != line][-(most_lines - 1):] + [line]) + "\n").encode())
    os.replace(new, path)


def place(work, patches, untold, sha, file, chat, name):
    given = read(os.path.join(work, "zip"), most_bytes)
    goes = os.path.join(patches, file)
    try:
        if os.path.lexists(goes):
            if hashlib.sha256(read(goes, most_bytes)).hexdigest() == sha:
                add_line(untold, "\t".join(["placed", file, chat]))
                say("same", "it's already there")
            say("refused", "a different zip with that file name is already waiting, and one never replaces another")
    except (OSError, ValueError):
        say("refused", "something else with that file name is already there")
    if os.path.lexists(os.path.join(patches, "done", file)):
        say("refused", "a zip with that file name has gone in before, so it needs a new one")
    for other in sorted(os.listdir(patches)):
        if other.endswith(".zip") and batch_name(os.path.join(patches, other)) == name:
            say("refused", f"the batch {name} is already waiting in another zip, which Phil has to take out first")
    free = os.statvfs(patches)
    if free.f_bavail * free.f_frsize < spare_bytes:
        say("stuck", "there's less than 1 GB free on the server")
    spare = os.path.join(patches, ".arriving")
    try:
        if os.path.lexists(spare):
            os.remove(spare)
        write_new(spare, given)
    except OSError:
        say("stuck", "the timer isn't allowed to write in patches/ yet")
    try:
        add_line(os.path.join(patches, ".delivered.tsv"), "\t".join([sha, time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), file, chat]))
        os.link(spare, goes)
        add_line(untold, "\t".join(["placed", file, chat]))
    except FileExistsError:
        say("refused", "something else with that file name is already there")
    except (OSError, ValueError):
        say("stuck", "it couldn't be saved in patches/")
    finally:
        os.remove(spare)
    say("placed", file)


def sent(patches, path):
    try:
        sha = hashlib.sha256(read(path, 64 * 1024 * 1024)).hexdigest()
        lines = read(os.path.join(patches, ".delivered.tsv"), 1024 * 1024).decode("utf-8", "replace").splitlines()
    except (OSError, ValueError):
        return
    for line in reversed(lines):
        bits = line.split("\t")
        if len(bits) == 4 and bits[0] == sha and chat_ok.fullmatch(bits[3]):
            print(bits[3])
            return


def named(path):
    print(batch_name(path) or "")


what, *given = sys.argv[1:]
{"fetch": fetch, "place": place, "sent": sent, "named": named, "add": add_line}[what](*given)
