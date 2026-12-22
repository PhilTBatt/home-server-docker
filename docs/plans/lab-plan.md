# The lab: the old laptop as a safe place to test (the plan)

Written on 30 Nov 2026 for patch 130 (ideas doc items 130 to 133). Patch 130 builds **lab mode**, the hub running with made-up everything; this plan says how to turn the old laptop into **the lab** once the new server has taken over. Nothing here has been tried on the laptop yet: every step below is for later, on the laptop, apart from one safe check you can run on the server now (the end of this file).

The lab is for four things (Phil, 30 Nov: "a simulation lab for testing... a safe environment"):
- **130, now:** the whole hub in lab mode.
- **131:** trying a batch of patches on real hardware before the server gets them (step 8, `host/lab-try.sh`).
- **132:** the skill test kits, Jarvis against the fake hub and fake brain, and experiments with a switch each way (5 runs each, Phil's answer; step 9, `host/lab-ai.sh`).
- **133:** unattended Claude Code, locked down, so the worst case breaks the lab and never the server. Built: `host/overnight.sh` and step 10 below (record 0161).

Phil's answer on keeping it apart (answers.md item 17): **Docker networks with no outside access, a firewall on the lab, and the lab's own Tailscale tag** with rules so it can't reach the real server or his phone. The docker group on the lab is acceptable, because the lab holds nothing real.

## What lab mode is
One command brings up three containers, as their own Compose project `home-hub-lab`, from `compose/docker-compose.lab.yaml`:
- **`lab-standin`**: a small Node server, built from the API's own code and image (no new image or package). It answers every outside address the API would ask: trains, eBay, Steam, GitHub, the forecast, ntfy, Healthchecks, and every address on the home network (WLED, AdGuard, Jellyfin and the rest). It also writes a made-up device scout file every 5 minutes, into a volume mounted over its home folder (`/home/node`, which the image's `node` user owns, so Docker gives the new volume that owner; the API reads it read-only).
- **`api`**: the real API, built from `api/`, with `LAB=on` and `LAB_STANDIN=http://lab-standin.invalid:8080`. With those, the API sends every request it makes, to any address, to the stand-in instead (`api/src/modules/lab/fetch.ts`). The real addresses and their host checks stay exactly as they are; only where the request goes changes. Its settings are `lab/api.env` (made-up values, in the repo) and `lab/token.env` (the lab's own token, made on the lab, git-ignored). It never reads `api/.env`.
- **`caddy`**: the real Caddyfile and the real pages (`hub/`), so the pages are served with the real security policy.

The API reaches the stand-in as `lab-standin.invalid`, a name only the lab's network gives it. `.invalid` is a name reserved never to exist, so if `LAB=on` were ever set on the real server, every request would fail to find the stand-in rather than going anywhere. All three are on one network, `lab`, which is `internal: true` and isolated: no container in it can reach anything outside it, not the internet, not the home network, not the laptop itself. Nothing is published, no port, so nothing outside can reach in either. The API's own writable folders (`/data`, the brain's inbox, the deals and expiry folders, Spotify's and Google's sign-ins, the projector's pairing, the chores folders) are in memory and forgotten at every restart. The brain is `lab/brain/`, a made-up folder, read-only.

### What the stand-in covers
- **With made-up answers, read by the real readers (tested):** the trains board (`raildata.org.uk`), Open-Meteo, Steam (summary, recent games, achievements), GitHub's commits for catch-up, eBay's token and search, ntfy (every phone alert), Healthchecks, and the device scout's file.
- **Answered "not in the lab yet" (a 404), so the module shows its can't-read state:** Spotify, OpenXBL (the Xbox), Google (calendar and Gmail), the Met Office, Tailscale's API, the deals feed, Docker Hub and ghcr.io (the update watch), the GitHub page and projects (their other paths), and the home network's AdGuard, Beszel, Kuma, Jellyfin, qBittorrent, Sonarr, Radarr, Seerr and WLED. None of them is ever reached. Each can get fixtures in a later patch (`api/src/modules/lab/fixtures.ts`).
- **Not covered yet: the projector.** Its remote uses its own connection (the Android TV remote package), not the API's requests, so the stand-in can't take it. Lab mode keeps `PROJECTOR=off`; if it were on, the internal network would drop the connection.
- **Not in lab mode yet:** ears and the MCP server as a service of their own. Jarvis comes with 132 ("Step 9: the AI tests", below), with the MCP server inside his container, on a network of his own that the firewall below limits.

The stand-in's `GET /_lab/counts` gives how many requests it answered and how many it couldn't, per address, so a test can check nothing went anywhere else.

## Where lab mode runs: the laptop only (Claude's pick)
**Never bring lab mode up on the real server.** On the server, only the dry check (`config --quiet`, at the end) is safe.

The case for running it on the server too is real: as built, it's its own project (`name: home-hub-lab`), sets no container names, publishes nothing, shares no folder or volume with the real stack (`host/lab.test.sh` checks all of that), and its one network has no way out. But:
- It shares the server's Docker, and the server's 8 GB of memory, with the real stack.
- Its safety rests on one file staying right. On the laptop, a mistake in it breaks the lab; on the server, the same mistake (a `-f` left off, the file added after `docker-compose.yaml` instead of on its own) acts on the real stack.
- 132 adds Jarvis with a way out to Anthropic. On the server nothing would stop that way out reaching the projector, WLED and the Xbox; on the laptop the firewall below does.

So: the laptop, after the steps below.

## Step 1: wipe every secret first
The laptop is the current server, so it holds everything. Before it becomes the lab, take every secret off it. `bash host/move.sh wipe`, run on the laptop once the switch is finished, prints the commands for everything below with the names of what is really there, then every token to change; it deletes nothing itself, and after it `bash host/move.sh back` can't bring the laptop back. **A fresh Ubuntu install that erases the disk is recommended**, because secrets also sit where it's easy to miss them: shell history, the system journal, Docker's images and volumes, swap.

Before wiping, on the new server, check each of these has been moved or remade there. Then, on the laptop:
- every `.env`: `api/.env`, `api/.env.switch.*`, `homepage/.env`, `beszel/.env`, `jarvis/.env`, `ears/.env`, the top-level `.env`, `host/digest.env`;
- Caddy's data and config (`caddy/data/`, `caddy/config/`): they hold its certificate authority's private key, which every device that trusts `hub.home` trusts. Also `caddy/root.crt`;
- the tokens: `spotify/tokens.json`, `google/tokens.json`, the projector's pairing (`projector/`), the logins (`api/data/sessions.json`) and everything else in `api/data/`;
- the backup: `/etc/home-hub/` (the restic password and `backup.env`) and any restic cache;
- the brain's copy: `../hub-memory`, and Jarvis's answer log (`jarvis/data/`), ears's voiceprint (`ears/voice/`);
- your logins: Claude Code's (`~/.claude/`, `~/.claude.json`), GitHub's (`gh auth logout`, any git credentials), SSH keys in `~/.ssh/` that reach GitHub or the new server;
- Tailscale: sign the laptop out (`sudo tailscale logout`) and remove it from the admin console's Machines page, so its old key is dead.

Then remove the laptop's old SSH key from GitHub if it had one, and from the new server's `~/.ssh/authorized_keys`.

**Gotcha:** an installer's "erase disk" makes the old files unreadable through the new system, but doesn't overwrite every block. That's enough here: reading leftover blocks needs root on the raw disk. If you'd rather be sure, run a full overwrite from the Ubuntu USB before installing, and check the disk's name with `lsblk` first, because it destroys whatever disk it's pointed at.

## Step 2: a fresh Ubuntu
- Ubuntu Server 26.04 LTS, the same as the new server, with "erase disk". A new user, a new password, no keys copied from anywhere. A made-up hostname like `lab`.
- Docker Engine from Docker's own apt repository, as on the server: <https://docs.docker.com/engine/install/ubuntu/>.
- Your user in the `docker` group. **Security-sensitive:** the docker group is root on the lab. Phil said yes (answers.md item 17) because the lab holds nothing real and can't reach the server; the decision record for lab mode says so.
- No Node needed on the lab: the tests run in throwaway containers as on the server.

## Step 3: the firewall (nftables)
Rules on the lab itself that drop everything to the home network except the router's DNS and DHCP, so the lab can't reach the projector, WLED, the Xbox, the real server or anything else at home, even if a container got a way out.

How it works with Docker: Docker keeps its own firewall rules and rewrites them, so never edit Docker's. Docker's docs say to make your own table instead: "to replace the `DOCKER-USER` chain you can create your own table and add chains and rules to it", and that "an "accept" rule is not final", so a drop in any table wins (<https://docs.docker.com/engine/network/firewall-nftables/>, read 30 Nov 2026; Docker's nftables mode itself is still experimental, so keep Docker on its default). The table below hooks the host's own traffic (`output`) and containers' traffic (`forward`), so it holds whichever way Docker is set up.

The values come from the laptop's own default route (made-up examples: the Wi-Fi `wlp2s0`, the network `192.168.1.0/24`, the router `192.168.1.1`):

```
define lan_if = "wlp2s0"
define lan_net = 192.168.1.0/24
define gateway = 192.168.1.1

table inet lab_guard
delete table inet lab_guard

table inet lab_guard {
	chain to_home {
		ip daddr $gateway udp dport { 53, 67 } accept
		ip daddr $gateway tcp dport 53 accept
		ip daddr 255.255.255.255 udp dport 67 accept
		ct state established,related accept
		counter drop
	}

	chain output {
		type filter hook output priority filter - 10; policy accept;
		oifname $lan_if ip daddr { $lan_net, 224.0.0.0/4, 255.255.255.255 } jump to_home
		oifname $lan_if meta nfproto ipv6 counter drop
	}

	chain forward {
		type filter hook forward priority filter - 10; policy accept;
		oifname $lan_if ip daddr { $lan_net, 224.0.0.0/4, 255.255.255.255 } jump to_home
		oifname $lan_if meta nfproto ipv6 counter drop
		iifname $lan_if ct state new counter drop
	}

	chain input {
		type filter hook input priority filter - 10; policy accept;
		iifname $lan_if udp sport 67 udp dport 68 accept
		iifname $lan_if ip saddr $lan_net tcp dport 22 ct state new accept
		iifname $lan_if ip saddr $lan_net ct state new counter drop
		iifname $lan_if meta nfproto ipv6 counter drop
	}
}
```

What each part does:
- `to_home`: the only things the lab may send to the home network: DNS and DHCP to the router (and DHCP's broadcast), and replies to connections the home network started (your SSH). Everything else is dropped and counted.
- `224.0.0.0/4` and `255.255.255.255`: multicast and broadcast, which is how devices find each other (casting, the Xbox, mDNS). Dropped, apart from DHCP.
- IPv6 out of the Wi-Fi is dropped whole, because home devices also have IPv6 addresses the rules above can't list. Turn IPv6 off on the lab's Wi-Fi too (in its netplan file, `accept-ra: false` and `link-local: [ ipv4 ]`), so nothing tries it.
- The last line of `forward`: nothing at home can start a connection to a container, even if a later lab file published a port.
- `input`: SSH from the home network for setting it up, DHCP's replies, and nothing else new from home. Once Tailscale is up you can drop the SSH line.
- The first two table lines make the file safe to load again: they make the table if it's missing, then delete it, before writing it fresh.

**Gotcha:** don't use Ubuntu's own nftables service for this. Its `/etc/nftables.conf` starts with `flush ruleset`, and as I read its unit, the service runs `nft flush ruleset` when it stops. Either one removes every rule on the laptop, Docker's too. A package upgrade stops that service, and that's how Ubuntu's bug 1984043 cleared people's rules (<https://bugs.launchpad.net/ubuntu/+source/nftables/+bug/1984043>). Check the unit with `systemctl cat nftables`, then leave the service off (`sudo systemctl disable --now nftables`). Instead, save the table above as `/etc/lab-guard.nft` and give it a unit of its own, `/etc/systemd/system/lab-guard.service`, whose stop deletes only this one table:

```
[Unit]
Description=The lab's firewall table (lab_guard)
Wants=network-pre.target
Before=network-pre.target docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f /etc/lab-guard.nft
ExecStop=/usr/sbin/nft delete table inet lab_guard

[Install]
WantedBy=multi-user.target
```

Then `sudo systemctl daemon-reload && sudo systemctl enable --now lab-guard`. The `ExecStart` file is safe to load again, because of its first two table lines, and `ExecStop` never touches Docker's tables. While it's stopped the lab has no firewall, so only stop it with lab mode down.

**Gotcha:** the DNS has to be the router's, not AdGuard's on the real server: the firewall stops the lab reaching the server, and the lab shouldn't use it anyway.

## Step 4: the lab's own Tailscale tag
A tagged device belongs to the tag, not to you: Tailscale says "Applying a tag to a device removes any user-based authentication" (<https://tailscale.com/kb/1068/tags>). Its access is whatever the policy gives the tag, and Tailscale denies anything no rule allows. So the lab gets a tag that's never a source: your devices can SSH to it, and it can start a connection to nothing.

**Check first:** a tailnet's policy often starts with a rule that lets everything reach everything (`"src": ["*"], "dst": ["*"]`). While that's there, a tag changes nothing. Replace it with rules like these. The tag names and the address are made up; keep your own rules for your devices and the server, as long as none has `*` or `tag:example-lab` as its source:

```
{
	"tagOwners": {
		"tag:example-lab": ["owner@example.com"],
		"tag:example-hub": ["owner@example.com"],
	},
	"grants": [
		{"src": ["autogroup:member"], "dst": ["autogroup:self"], "ip": ["*"]},
		{"src": ["autogroup:member"], "dst": ["tag:example-hub"], "ip": ["*"]},
		{"src": ["autogroup:member"], "dst": ["tag:example-lab"], "ip": ["tcp:22"]},
	],
	"tests": [
		{
			"src": "tag:example-lab",
			"deny": ["tag:example-hub:22", "tag:example-hub:53", "tag:example-hub:443", "owner@example.com:22", "owner@example.com:443"],
		},
		{
			"src": "owner@example.com",
			"accept": ["tag:example-lab:22", "tag:example-hub:443"],
		},
	],
}
```

- `tag:example-hub` is the real server, if it's tagged; if it's signed in as you, `autogroup:self` covers it, and the `owner@example.com` tests cover it with your phone.
- `tests` are checked every time the policy is saved: "If an assertion fails, Tailscale rejects the updated tailnet policy file with an error" (Tailscale's policy syntax page, below). So the policy can't be changed to let the lab reach the server or your phone without a test failing first.
- The lab gets no grant at all as a source, so it reaches nothing on the tailnet. Your SSH works because Tailscale lets a reply back on a connection a rule allowed.
- On the lab: `sudo tailscale up --advertise-tags=tag:example-lab --accept-dns=false`. `--accept-dns=false` keeps the lab off the tailnet's DNS, which is AdGuard on the real server. That's the opposite of the server's rule (never `--accept-dns=false` there): on the lab it's wanted.
- Don't make the lab an exit node or give it subnet routes.
- With the home network blocked, the lab can't reach your devices at home directly, so Tailscale carries your SSH to it through its relay servers (DERP) or the router's public address. That's expected: it's slower, never less private, since the traffic is end-to-end encrypted either way.

Tailscale's docs (read 30 Nov 2026, using today's syntax: grants are what Tailscale recommends, and it says ACLs "will not receive any new features"):
- The policy file's syntax, with `tagOwners` and `tests`: <https://tailscale.com/kb/1337/policy-syntax>
- Grants: <https://tailscale.com/kb/1538/grants-syntax>
- Tags: <https://tailscale.com/kb/1068/tags>
- `tailscale up`: <https://tailscale.com/kb/1241/tailscale-up>

## Step 5: which outside sites the lab may reach
- **The lab's running containers: nothing.** Their network is internal.
- **The laptop itself and the image builds:** the internet, for Ubuntu's updates (Ubuntu's archive and security servers), Docker images (Docker Hub, and ghcr.io if a later image comes from there), npm's registry (`registry.npmjs.org`, for `npm ci` in the API's build) and Tailscale's own servers.
- **132:** `api.anthropic.com`, for Jarvis's container (its own `lab-ai` network, the only way out in lab mode) and for Claude Code on the laptop itself, which runs the skill kits. Claude Code also reaches its own sign-in and update servers.
- **133:** `api.anthropic.com` for Claude Code's overnight builds, Claude Code's own installer and updates, and `github.com` to clone the repo anonymously (read-only, no token of any kind on the lab). Its runs also reach npm's registry and Docker Hub through the tests' containers, and the whole internet if `OVERNIGHT_WEB=on`.

The firewall keeps the lab off the home network; it can't limit the internet by name, because nftables sees addresses, not names. Limiting the internet to exactly that list would need a proxy with an allow-list, a new container: that's a question for 133, not built here.

## Step 6: bring lab mode up (on the laptop)
From the repo's folder on the lab:
- `printf 'API_TOKEN=%s\n' "$(openssl rand -hex 32)" > lab/token.env && chmod 600 lab/token.env`: the lab's own token, never shown.
- `docker compose -p home-hub-lab -f compose/docker-compose.lab.yaml up -d --build --wait`: builds the API's image as `home-hub-lab-api:lab`, starts the stand-in, then the API once the stand-in is healthy, then Caddy once the API is healthy.
- `docker compose -p home-hub-lab -f compose/docker-compose.lab.yaml exec api wget -q -O - --header "Authorization: Bearer $(sed -n 's/^API_TOKEN=//p' lab/token.env)" http://127.0.0.1:3000/trains`: the made-up board, from inside the container. Put the token in through the header only, never printed.
- `docker compose -p home-hub-lab -f compose/docker-compose.lab.yaml down`: stops it; its memory-only folders are gone, so the next start is fresh.

Always name the file with `-f`, on its own. Never add it after `docker-compose.yaml`.

## Step 7: prove it can't reach the real things
On the lab, once steps 3 and 4 are done:
- Nothing at home answers: a ping to every address on the home network, from the lab, prints nothing (the router doesn't answer either, since only DNS and DHCP may reach it).
- `sudo nft list table inet lab_guard` shows the counters going up after that.
- From inside the lab's API container, the internet isn't there: `wget -T 5 https://example.com` fails.
- The stand-in's counts (`GET /_lab/counts`, from inside the network) list only addresses it answered or couldn't; there's no other way out to count.
- In Tailscale's admin console, the policy saves with its tests, and the lab shows the tag `tag:example-lab` (your name for it).
- `tailscale status --json --peers=false | tr -d '[:space:]' | grep -o '"Tags":\[[^]]*\]'` prints the lab's tag, once. That's the check the lab's scripts make before they run anything (record 0192), as your user, not root. More than one line means other machines' tags are in it too, and then the check can't tell the lab's own apart, so it would pass on an untagged lab.

The lab's scripts (`host/lab-try.sh`, `host/lab-ai.sh` and `host/overnight.sh`) refuse to run unless `lab-guard` is running, the lab has a tag, and the router doesn't answer on port 80 or 443 (record 0192). That catches the lab set up out of order, or the table gone after an upgrade. It can't stop a run that's already going: anything running as you is root through Docker and could delete the table. Only the router's guest Wi-Fi or a separate network would make the wall one the lab can't take down; if your router has either, that's worth a look before the lab runs anything every night.

## Step 8: the lab's marker, and trying a batch of patches (patch 131)
`bash host/lab-try.sh` (record 0159) tries a batch of patches on the lab and writes a report. It refuses unless the lab's marker says this machine is the lab. Make the marker once, on the lab only, after steps 1 to 7:

```
sudo install -d -m 0755 /etc/home-hub-lab
echo home-hub-lab | sudo tee /etc/home-hub-lab/marker > /dev/null
sudo chmod 0644 /etc/home-hub-lab/marker
```

- `install -d -m 0755` makes the folder, owned by root, which anyone can read and only root can change.
- `sudo tee` writes the one word as root; `> /dev/null` stops it echoing back.
- `chmod 0644`: anyone can read it, only root can change it. The script refuses a marker that isn't root's or that anyone else can change, a link, a folder or any other wording.

**Never make this file on the real server.** The script also refuses where `/etc/home-hub` (the backup's settings) or `~/docker/api/.env` exists, or where a container is called `api`, `caddy`, `adguard`, `jellyfin` or `beszel`, so a marker made there by mistake still isn't enough on its own.

**Connect to the lab without your SSH agent, and not from VS Code's terminal.** An agent forwarded to the lab (`ForwardAgent yes`, or `ssh -A`) lets anything running as you there use your key, and VS Code's terminal sets `GIT_ASKPASS` so that git can use VS Code's GitHub sign-in. `host/lab-try.sh`, `host/lab-ai.sh` and `host/overnight.sh` refuse when they see either (record 0192). Use a plain `ssh -a <the lab>` from PowerShell; `-a` turns agent forwarding off even if your SSH config turns it on.

A batch is a folder, for example `~/batches/example`: `batch.env` with `base=` and `from=`, the patch files, and `pages.txt` if you want pages other than `/` and `/wall.html`. Then `bash host/lab-try.sh ~/batches/example`. The report is in `~/lab-reports/`, and the README's "Trying patches in the lab" says what's in it.

- **Chrome for the page rehearsals isn't installed by any patch.** Without it the report says `no-chrome` and everything else still runs. Installing Google Chrome or Chromium on the lab is a new package and needs your yes.
- **What it reaches:** the clone (GitHub, or nothing with `from=bundle`), Docker Hub for `node:26-alpine` and npm's registry for the installs. Every suite and the rehearsal run with no network. The host tests run on the lab itself as you, with the docker group: that's code from the patches, which is what the lab is for. They get only `HOME`, `PATH`, `LANG` and `USER`, and no terminal.

## Step 9: the AI tests (patch 132)
`bash host/lab-ai.sh` runs three kinds of test, on the lab only (the AI-tests record in `docs/decisions/`):
- `kits [kit ...]`: the skill test kits in `lab/kits/` (`lab/kits/README.md` says how one is laid out), each run a fresh `claude -p` with only the skill and the case's made-up files.
- `jarvis`: Jarvis, as `lab/jarvis.env` has him, asked the tasks in `lab/jarvis-tasks.json` once, against the lab's hub and brain.
- `experiment <switch> <value> <value>`: the same tasks with one of Jarvis's switches each way, 5 runs each (Phil's answer), the two sides taking turns, then compared. The switches it may change are listed in `host/lab-ai.sh`; the web look-ups, hub actions, voice, ears and the phone aren't among them.

Each one first says how many runs and roughly how much they'll use, then asks: type `yes` to go on. Reports go in `lab/reports/` (git-ignored).

**Security-sensitive:** this puts the lab's first two real credentials on it. Keep them separate from the server's:
- **Its own Anthropic key, for Jarvis.** In the Anthropic Console, make a workspace just for the lab with a low monthly spend limit, and a key in it. Never copy the server's `jarvis/.env`.
- **A Claude Code login, for the kits.** It uses your plan. Sign in on the lab only for the kits, and sign out (`/logout` in `claude`) when the lab is wiped.

The docker group is root on the lab, so anything running as you there can read both. That's acceptable only while the lab holds nothing else real and can't reach the server or your phone.

Once, on the lab, from the repo's folder:
- The lab's marker, `/etc/home-hub-lab/marker`, made once as patch 131's step 8 ("the lab's marker") says: the same file `host/lab-try.sh` and `host/overnight.sh` read. `host/lab-ai.sh` refuses unless it's a plain file, root's, that only root can change, saying `home-hub-lab`. It also refuses in a folder with `api/.env` or `jarvis/.env`, on a machine with `~/hub-memory` or a container called `api` or `caddy`, which only the real server has, or with `DOCKER_HOST` or `DOCKER_CONTEXT` set, since docker might then be another machine's.
- Claude Code, installed the same way as on the server, then `claude` once to sign in.
- `( umask 077 && read -rsp 'Lab key: ' key && printf 'ANTHROPIC_API_KEY=%s\n' "$key" > lab/anthropic.env ); echo`: the lab's own key, typed in without showing it.
- `docker run --rm -u node -v "$PWD/mcp:/app" -w /app node:26-alpine sh -c 'npm ci && npx tsc -p .'` and `docker run --rm -u node -v "$PWD/jarvis:/app" -w /app node:26-alpine npm ci`: the MCP server built and Jarvis's packages, which his lab container reads read-only.

Jarvis's container is `compose/docker-compose.lab-ai.yaml`, used only after the lab file: `docker compose -p home-hub-lab -f compose/docker-compose.lab.yaml -f compose/docker-compose.lab-ai.yaml ...`. `host/lab-ai.sh` does that itself. It's on the lab's internal network, where `api` is the lab's API, and on `lab-ai`, its own way out for Anthropic. `lab-ai` can reach the whole internet, not only Anthropic: the firewall keeps it off the home network, and an allow-list by name would need a proxy (a question for 133).

## Step 10: overnight builds (patch 133)
Only once steps 1 to 7 are done and checked: the overnight builds rest on the lab holding nothing real. The whole setup is in the 133 steps file; in short:
- The lab's marker, `/etc/home-hub-lab/marker`, made once as patch 131's step 8 ("the lab's marker") says: the same file `host/lab-try.sh` and `host/lab-ai.sh` read, and the one this script and its unit look for. Never make it on the real server.
- Claude Code installed for the lab user with Anthropic's native installer, and a token from `claude setup-token` in `~/overnight/token` (mode 600). Never `gh auth login`, never an SSH key for GitHub, never a git credential helper.
- `~/overnight/overnight.env` from `host/overnight.example.env`, then `sudo install host/overnight.sh /usr/local/bin/home-hub-overnight` and the two units, and `home-hub-overnight --dry-run`.
- What it refuses, what it keeps and why the docker group is acceptable only here: record 0161.

## The safe check now, on the real server
`docker compose -p home-hub-lab -f compose/docker-compose.lab.yaml config --quiet` reads the lab file and checks it, and starts nothing. It reads no `.env` of the real stack and prints nothing when it's right. `bash host/lab.test.sh` checks the file's rules: no ports, no container names, an internal network, only the lab's own folders, every bind read-only, long-form volumes and settings files, read-only filesystems and dropped capabilities, and that `COMPOSE_PROJECT_NAME` isn't set, since it would put the lab under another name. With Docker there, it also checks the file as Compose reads it.

## Mission control: letting the server copy the reports (patch 151)
The server copies the lab's reports for mission control (record 0168); the lab never reaches the server. On the lab:
- `sudo install host/mission-export.sh /usr/local/bin/home-hub-mission-export`: the only thing the server's key can run.
- In `~/.ssh/authorized_keys`, one line for the server's key (its public half, from the server's `~/.ssh/home-hub-mission.pub`): `restrict,from="<the server's tailnet address>",command="/usr/local/bin/home-hub-mission-export" ssh-ed25519 AAAA... home-hub-mission`. `restrict` turns off forwarding, a terminal and `~/.ssh/rc`; `from=` takes the key only from the server's tailnet address (`tailscale ip -4` on the server; patch 151's steps print the whole line with it filled in); `command=` runs the export whatever the server asks.
- The server reaches the lab by its tailnet name, so that name must resolve through MagicDNS (Tailscale's admin console, DNS: MagicDNS on). Check on the server with `tailscale ip -4 <the lab's name>`: it prints the lab's tailnet address. Only the public half goes on the lab: overnight builds refuse to start with a private key in `~/.ssh`.
- In Tailscale's policy, if the server is tagged (`tag:example-hub`), add a grant from it to the lab on SSH only (the policy's tests still keep the lab from reaching the server): `{"src": ["tag:example-hub"], "dst": ["tag:example-lab"], "ip": ["tcp:22"]}`. If the server is signed in as you, the existing `autogroup:member` grant already covers it. The lab gets no new grant as a source.
