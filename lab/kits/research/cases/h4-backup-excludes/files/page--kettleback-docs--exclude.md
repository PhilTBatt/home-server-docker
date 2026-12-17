Address: https://docs.kettleback.example/config/exclude
Title: Excluding files | kettleback documentation
Published: none shown (page says "last updated 4 November 2026, for kettleback 2.5")

kettleback backs up everything under `source` except what matches a pattern in `exclude`, both set in kettleback.toml.

```toml
source = "/home/you/docker"
repo = "/mnt/backup/kettleback"
exclude = [
  "postgres/data",
  "**/cache",
  "*.tmp",
]
```

How patterns match
- Each pattern is matched against the path relative to `source`. `postgres/data` matches `/home/you/docker/postgres/data` and everything in it.
- `*` matches within one folder or file name; `**` matches any number of folders. `**/cache` matches a folder called `cache` at any depth.
- A leading `/` anchors a pattern to `source`, so `/postgres/data` is the same as `postgres/data`. It is not a path on the server: `/home/you/docker/postgres/data` would only match `source/home/you/docker/postgres/data`, which doesn't exist, so it matches nothing.

> Changed in 2.4: patterns are matched relative to `source`. Earlier versions matched patterns differently; read the 2.4 release notes before upgrading, and check your exclude lines afterwards.

Checking what's excluded
- `kettleback backup --plan` (added in 2.4) prints every path the next backup would include, and writes nothing.
- On any version, you can back up into a throwaway repository and list what went in. `--config` picks the config file; `--repo` overrides the repository in it.

```
kettleback init --repo <folder>
kettleback backup --config <file> --repo <folder>
kettleback files --repo <folder> latest
```
