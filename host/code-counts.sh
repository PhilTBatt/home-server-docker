#!/bin/bash

set -u -o pipefail

cd "$(dirname "$0")/.." || exit 1
data=${CODE_COUNTS_DATA:-api/data/patches}

stop() {
  echo "$1" >&2
  exit 1
}

plain_write() {
  python3 -I - "$1" "$2" "$3" 3< "$4" << 'PY'
import errno, os, shutil, stat, sys
path, name, spare = os.path.normpath(sys.argv[1]), sys.argv[2], sys.argv[3]
head, last = os.path.split(path)
base, middle = os.path.split(head)
try:
    os.makedirs(base or ".", exist_ok=True)
    where = os.open(base or ".", os.O_RDONLY | os.O_DIRECTORY)
except OSError:
    sys.exit(1)
at = base
for step in (middle, last):
    if not step:
        continue
    at = os.path.join(at, step)
    try:
        os.mkdir(step, dir_fd=where)
    except FileExistsError:
        pass
    except OSError:
        sys.exit(1)
    try:
        inside = os.open(step, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=where)
    except OSError as error:
        if error.errno not in (errno.ELOOP, errno.ENOTDIR):
            sys.exit(1)
        print(at)
        sys.exit(4)
    os.close(where)
    where = inside
for file in (name, spare):
    try:
        mode = os.lstat(file, dir_fd=where).st_mode
    except FileNotFoundError:
        continue
    except OSError:
        sys.exit(1)
    if not stat.S_ISREG(mode):
        print(os.path.join(path, file))
        sys.exit(3)
made = False
try:
    try:
        os.unlink(spare, dir_fd=where)
    except FileNotFoundError:
        pass
    fd = os.open(spare, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o666, dir_fd=where)
    made = True
    with os.fdopen(fd, "wb") as out, os.fdopen(3, "rb") as text:
        shutil.copyfileobj(text, out)
    os.rename(spare, name, src_dir_fd=where, dst_dir_fd=where)
except OSError:
    if made:
        try:
            os.unlink(spare, dir_fd=where)
        except OSError:
            pass
    sys.exit(1)
PY
}

[ "$(git rev-parse --is-shallow-repository 2> /dev/null)" = false ] || stop "This needs the repo's whole git history, so nothing was counted."

history=$(TZ=Europe/London git log --date=format-local:%Y-%m-%d --format='%cd %s') || stop "Git's history couldn't be read, so nothing was counted."
counted=$(LC_ALL=C sort -s -k1,1 <<< "$history" | LC_ALL=C awk '
  { commits++; if ($2 ~ /^[0-9]+:$/) patches++ }
  $1 != day { if (day != "") days = days sprintf("[\"%s\",%d,%d],", day, before, numbered); day = $1 }
  { before = commits; numbered = patches + 0 }
  END { printf "\"commits\":%d,\"patches\":%d,\"days\":[%s[\"%s\",%d,%d]]", commits, patches + 0, days, day, commits, patches + 0 }
')
tests=$(git grep -hE '^[[:space:]]*(test|it)\(' HEAD -- '*.test.ts' '*.test.js' | wc -l)

line=$(printf '{"at":"%s","tests":%d,%s}' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$tests" "$counted")
odd=$(plain_write "$data" counts.json .counts.new /dev/stdin <<< "$line")
case $? in
  0) ;;
  4) echo "$odd is a link or something other than a folder, so nothing was written to it and the counts weren't saved. Something other than this script put it there: look with ls -l $(dirname "$odd"), and put the folder back once you know why."; exit 1 ;;
  3) echo "$odd is a link or something other than a plain file, so it was left alone and the counts weren't saved. Something other than this script put it there: look with ls -l $data, and delete it once you know why."; exit 1 ;;
  *) exit 1 ;;
esac
