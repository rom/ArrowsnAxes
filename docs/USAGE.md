# ArrowsnAxes: installation and usage

* [1. Requirements](#1-requirements)
* [2. Build and run](#2-build-and-run)
* [3. Configuration](#3-configuration)
* [4. HTTPS certificates](#4-https-certificates)
* [5. Install as a hardened service](#5-install-as-a-hardened-service)
* [6. Behind a reverse proxy](#6-behind-a-reverse-proxy)
* [7. Playing](#7-playing)
* [8. Arcade launcher](#8-arcade-launcher)
* [9. Development](#9-development)
* [10. Troubleshooting](#10-troubleshooting)

Architecture: [DESIGN.md](DESIGN.md). Hardening: [SECURITY.md](SECURITY.md).

## 1. Requirements

* **To build:** Go 1.24 or newer and `make`. The client needs no build step
  and the only Go dependency is `golang.org/x/sys`.
* **To run:** any Linux, macOS or Windows machine. The sandbox (Landlock,
  seccomp) is Linux only; Landlock needs kernel 5.13+ (TCP port rules 6.7+).
  Without it the server runs unconfined and warns, unless `-sandbox-strict`.
* **To play:** a current browser (Chrome, Edge, Firefox, Safari) on a phone,
  tablet, computer or TV. Gamepads work through the Gamepad API.

## 2. Build and run

```bash
git clone https://github.com/rom/ArrowsnAxes.git
cd ArrowsnAxes
make build
```

```bash
./bin/arrowsnaxes
```

Open <http://127.0.0.1:8080/>. The binary is static (`CGO_ENABLED=0`) and
contains the whole client, so you can copy `bin/arrowsnaxes` anywhere.

Useful targets:

| Target | What it does |
|--------|--------------|
| `make build` | Builds `bin/arrowsnaxes` |
| `make run PORT=9000` | Builds and runs on port 9000, scores in `./data` |
| `make demo` | Builds and starts straight into demo mode |
| `make dev` | Serves `web/public` from disk with debug logging: edit and reload |
| `make test` | `go vet` (also for macOS and arm64) and the tests |
| `make certs` | Self-signed certificate in `./tls` (section 4) |
| `make certs-letsencrypt DOMAIN=… EMAIL=…` | Let's Encrypt certificate (section 4) |
| `make install` / `make uninstall` | Hardened systemd service (section 5) |

To play on other devices in your network, listen on all interfaces:

```bash
./bin/arrowsnaxes -listen 0.0.0.0 -port 8080
```

## 3. Configuration

Every setting can come from four places. Later ones win:

1. built-in defaults,
2. a JSON file given with `-config FILE` (or `ARROWSNAXES_CONFIG`); unknown
   keys are an error, so typos do not go unnoticed,
3. environment variables `ARROWSNAXES_<KEY>`, where `<KEY>` is the JSON key
   in upper snake case (`dataDir` → `ARROWSNAXES_DATA_DIR`); lists are comma
   separated,
4. command-line flags.

`-print-config` prints the effective configuration and exits; `-h` lists
every flag. A complete sample is [`configs/arrowsnaxes.json`](../configs/arrowsnaxes.json).

### Network and TLS

| Flag | JSON key | Default | Meaning |
|------|----------|---------|---------|
| `-listen` | `listen` | `127.0.0.1` | Address to listen on; empty means all interfaces |
| `-port` | `port` | `8080` | TCP port |
| `-tls-cert`, `-tls-key` | `tlsCert`, `tlsKey` | | PEM certificate (full chain) and key: serve HTTPS. `SIGHUP` reloads them |
| `-http-redirect-port` | `httpRedirectPort` | `0` | With TLS, also listen here and redirect HTTP to HTTPS |
| `-trusted-proxies` | `trustedProxies` | | CIDRs/IPs of reverse proxies whose `X-Forwarded-For` is believed |
| `-trust-proxy-headers` | `trustProxyHeaders` | `false` | Shorthand: trust loopback proxies |
| `-frame-ancestors` | `frameAncestors` | `*` | CSP `frame-ancestors`: who may embed the game |

### Game defaults

These are defaults for new players; each player can change them in Settings.

| Flag | JSON key | Default | Meaning |
|------|----------|---------|---------|
| `-title` | `title` | `ArrowsnAxes` | Browser tab title |
| `-lang` | `language` | `auto` | Interface language: `auto` (the browser's), `en` or `sv` |
| `-difficulty` | `difficulty` | `normal` | `super-easy`, `easy`, `normal`, `hard`, `super-hard`, `insane` |
| `-start-level` | `startLevel` | `1` | Level a new campaign starts at (1–40) |
| `-music-volume` | `musicVolume` | `70` | 0–100 |
| `-sfx-volume` | `sfxVolume` | `80` | 0–100 |
| `-demo` | `demo` | `false` | Start directly in demo mode (kiosks, shop windows) |
| `-attract-timeout` | `attractTimeout` | `60` | Seconds idle on the title screen before the demo starts; 0 = never |

### Scores and storage

| Flag | JSON key | Default | Meaning |
|------|----------|---------|---------|
| `-data-dir` | `dataDir` | `data` | Directory for `scores.json` |
| `-max-scores` | `maxScores` | `10` | Entries kept per difficulty |
| `-score-rate` | `scoreRate` | `5` | Score submissions per client IP and minute |
| `-score-burst` | `scoreBurst` | `3` | Submissions allowed in a burst |
| `-web-dir` | `webDir` | | Serve the client from this directory instead of the embedded copy |

### Process and logging

| Flag | JSON key | Default | Meaning |
|------|----------|---------|---------|
| `-sandbox` | `sandbox` | `true` | Confine the process on Linux (no_new_privs, Landlock, capabilities, seccomp) |
| `-sandbox-strict` | `sandboxStrict` | `false` | Refuse to start if a sandbox layer is unavailable |
| `-seccomp-action` | `seccompAction` | `errno` | Unlisted system calls fail with `errno` or `kill` the process |
| `-user`, `-group` | `user`, `group` | | When started as root: switch to this user after opening the ports |
| `-log-level` | `logLevel` | `info` | `debug`, `info`, `warn`, `error` |
| `-log-format` | `logFormat` | `text` | `text` or `json` |
| `-config` | | | JSON configuration file |
| `-print-config` | | | Print the effective configuration and exit |
| `-version` | | | Print the version and exit |

Examples:

```bash
./bin/arrowsnaxes -port 9000 -difficulty hard -lang sv
```

```bash
ARROWSNAXES_PORT=9000 ARROWSNAXES_DEMO=true ./bin/arrowsnaxes
```

```bash
./bin/arrowsnaxes -config /etc/arrowsnaxes/config.json -print-config
```

URL parameters override the operator defaults for one browser:
`?lang=sv`, `?difficulty=hard`, `?demo=1`.

## 4. HTTPS certificates

### Self-signed (LAN, testing)

`scripts/gen-selfsigned.sh` creates a small private CA and a server
certificate signed by it. Import `ca.pem` into the browsers or devices once;
renewed certificates are then trusted automatically because the CA is reused.

```bash
scripts/gen-selfsigned.sh -o tls -n game.lan -n localhost -i 192.168.1.20
```

```bash
./bin/arrowsnaxes -listen 0.0.0.0 -port 8443 -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem
```

Options: `-o DIR` output directory, `-n NAME` DNS names, `-i IP` addresses,
`-D DAYS` validity (default 397, the most browsers accept), `-k ec|rsa` key
type, `-g GROUP` group that may read the key. `make certs` runs it with the
defaults.

### Let's Encrypt (public servers)

`scripts/letsencrypt.sh` obtains a certificate with certbot (or acme.sh when
certbot is missing), installs it into `/etc/arrowsnaxes/tls` and adds a
renewal hook that copies renewed certificates and sends `SIGHUP`, so the
server picks them up without dropping players.

```bash
sudo scripts/letsencrypt.sh -d game.example.com -m admin@example.com
```

| Option | Meaning |
|--------|---------|
| `-d DOMAIN` | Host name, repeatable; the first one names the certificate |
| `-m EMAIL` | Account e-mail for expiry notices |
| `-w DIR` | Webroot for HTTP-01 when another web server owns port 80 (otherwise certbot's standalone mode; port 80 must be free) |
| `-p PLUGIN`, `-P FILE` | DNS-01 plugin and credentials instead of HTTP-01 |
| `-t DIR` | Target directory (default `/etc/arrowsnaxes/tls`) |
| `-s` | Staging environment, for testing |
| `-r` | Only install the renewal hook |

Then point the configuration at the files (ports below 1024 need the
capability noted in section 5, or use 8443 and a firewall redirect):

```json
"port": 443,
"httpRedirectPort": 80,
"tlsCert": "/etc/arrowsnaxes/tls/fullchain.pem",
"tlsKey": "/etc/arrowsnaxes/tls/privkey.pem"
```

The systemd units also contain a path unit (`arrowsnaxes-certs-reload.path`)
that reloads the server whenever the certificate files change.

## 5. Install as a hardened service

On a systemd-based Linux:

```bash
make install
```

`scripts/install.sh` (run through `sudo` by `make install`):

* creates the system user `arrowsnaxes`,
* installs the binary to `/usr/local/bin/arrowsnaxes`, owned by root,
* creates `/etc/arrowsnaxes/config.json` from the sample if it does not
  exist yet, plus `/etc/arrowsnaxes/tls` and `/var/lib/arrowsnaxes`,
* installs `arrowsnaxes.service` and the certificate reload units,
* loads the SELinux module (if SELinux is enabled and the policy
  development files are present) or the AppArmor profile (if AppArmor is
  enabled),
* enables and starts the service.

Edit the configuration and restart:

```bash
sudoedit /etc/arrowsnaxes/config.json
```

```bash
sudo systemctl restart arrowsnaxes
```

```bash
journalctl -u arrowsnaxes -f
```

The unit runs with no capabilities at all (to bind 80/443 directly, follow
the comment in the unit, or use a reverse proxy), a read-only file system
except the data directory,
private `/tmp` and devices, a system-call filter, `MemoryDenyWriteExecute`
and more; on top of that the server applies its own sandbox. If you change
the port, adapt `SocketBindAllow=` in the unit (by default 80, 443, 8080 and
8443 are allowed). Use `systemd-analyze security arrowsnaxes` to see the
exposure score. All layers, and how to check them, are described in
[SECURITY.md](SECURITY.md).

SELinux (Fedora, RHEL, Alma, Rocky):

```bash
sudo dnf install selinux-policy-devel
```

```bash
sudo deploy/selinux/build.sh
```

AppArmor (Debian, Ubuntu, SUSE) is loaded by the install script; manually:

```bash
sudo apparmor_parser -r deploy/apparmor/usr.local.bin.arrowsnaxes
```

Uninstall (keeps configuration and scores):

```bash
make uninstall
```

## 6. Behind a reverse proxy

Let the proxy terminate TLS, keep the server on loopback and tell it which
proxy to believe, so rate limits apply to the real client address:

```bash
./bin/arrowsnaxes -listen 127.0.0.1 -port 8080 -trusted-proxies 127.0.0.1/32,::1/128
```

nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Caddy:

```caddyfile
game.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

The game also works under a sub-path (`/games/arrowsnaxes/`): it only uses
relative URLs.

## 7. Playing

### Campaign

*New campaign* asks for your name and a difficulty, then tells the story in
the pub. The level map shows the 40 levels; win one to unlock the next.
Each win raises **XP** (rank), **stamina** (steadier aim) and **strength**
(wider green zone). Losing costs a life, a boss win gives one. When the
lives run out, or after you beat the Grand Marshal at level 40, your score
goes to the Top 10.

*Free play* lets you pick any discipline, rules, venue, opponent and
difficulty. *Watch demo* (or idling on the title screen) shows AI against
AI.

### How to throw

1. **Aim.** Move the crosshair onto the target. It sways; hold *fine aim*
   (Shift) to steady it.
2. **Charge.** Hold *throw* (Space, left mouse button, A on a gamepad, the
   THROW button on touch screens). A power meter runs up and down.
3. **Release in the green zone.** Too weak throws low, too strong throws
   high. Axes and knives also need the right spin, or they bounce off.
   With the bow, holding draws it; release before your arm starts shaking,
   and allow for the wind.
4. **Killshot** (axes): press K before the throw to call the blue dots:
   8 points, or nothing.

### Controls

| Action | Keyboard (default) | Gamepad | Mouse / touch |
|--------|--------------------|---------|---------------|
| Aim | Arrow keys or WASD | Left stick or D-pad | Move / drag |
| Throw (hold to charge) | Space or Enter | A or RT | Left button / THROW button |
| Fine aim | Shift | LB or LT | |
| Killshot | K or X | X | KILLSHOT button |
| Switch view (3D / FPV / 2D) | V or C | RB | 👁 button |
| Pause / back | Esc or P | Start / B | ❚❚ button |
| Skip cutscene | Tab or N | Y | |

Every key can be changed in *Settings → Controls* (two keys per action).

### Views

* **3D perspective**: both throwers and the target in one scene, down the lane.
* **First person (FPV)**: the target fills the screen, your hand in the corner.
* **2D side view**: classic side-on view with the target face in an inset.

Choose the default in *Settings → Game → Camera view*; switch at any time
during a match.

### Settings

| Tab | Settings |
|-----|----------|
| Game | Player name, **language** (automatic, English, Svenska), default difficulty, camera view, graphics quality (high for 4K, medium, low to save battery), reduced motion, hints, automatic cutscene dialogue, vibration, aim sensitivity |
| Audio | Music and effects volume, test sound |
| Controls | Two keys per action, reset |
| Look & theme | Six colour themes (Oak & Brass, Neon Club, Tivoli Candy, Forest Range, Midnight Steel, High Contrast) and the character editor |

Settings and campaign progress are stored in the browser (`localStorage`).

## 8. Arcade launcher

ArrowsnAxes plugs into [rom/arcadelauncher](https://github.com/rom/arcadelauncher).
Add this entry to the `games` list of the launcher's `arcade.json`, and
copy [`docs/images/arcade-cover.jpg`](images/arcade-cover.jpg) (960×600) to
the launcher's `web/img/covers/arrowsnaxes.jpg`:

```json
{
  "id": "arrowsnaxes",
  "title": "ArrowsnAxes",
  "tagline": "Darts, axes, knives, arrows and balls",
  "description": "Throw your way through 40 levels in the pub, the tivoli, the amusement park, the club, the barn and the target range. Beat three bosses and the Grand Marshal von Bullseye. Six difficulties, three camera views.",
  "genre": "Sports",
  "color": "#e6a84a",
  "cover": "arrowsnaxes.jpg",
  "players": "1",
  "tags": ["darts", "axes", "archery", "40 levels", "6 difficulties"],
  "command": "arrowsnaxes",
  "args": ["-listen", "{address}", "-port", "{port}", "-data-dir", "{data}", "-trusted-proxies", "127.0.0.1/32,::1/128"],
  "healthPath": "/healthz",
  "highScores": {
    "paths": ["/api/scores?difficulty=all"],
    "list": "entries",
    "name": "name",
    "score": "score",
    "date": "date",
    "detail": "difficulty",
    "submitPath": "/api/scores"
  },
  "nativeGamepad": true,
  "controls": [
    { "keys": "Arrows / mouse / touch", "action": "Aim" },
    { "keys": "Space (hold)", "action": "Charge and throw" },
    { "keys": "Shift", "action": "Fine aim" },
    { "keys": "K", "action": "Call killshot" },
    { "keys": "V", "action": "Switch view" },
    { "keys": "Esc / P", "action": "Pause" }
  ],
  "keys": {
    "up": "ArrowUp", "down": "ArrowDown", "left": "ArrowLeft", "right": "ArrowRight",
    "a": "Space", "b": "Escape", "x": "KeyK", "y": "KeyV",
    "start": "Enter", "select": "Escape"
  },
  "source": {
    "repo": "https://github.com/rom/ArrowsnAxes",
    "build": "make build",
    "install": ["bin/arrowsnaxes:arrowsnaxes"]
  }
}
```

What happens:

* The launcher starts the server with its own address, port and data
  directory, waits for `/healthz` and shows the game in a frame.
* Inside the launcher the title and pause menus have *Exit to arcade*. It
  stops the music and tells the launcher to close the game (the launcher's
  hold-Esc gesture works too). The server shuts down cleanly on SIGTERM.
* The launcher's high score screens read the Top 10 from
  `/api/scores?difficulty=all`.

Pass `-lang sv` in `args` for a Swedish arcade.

## 9. Development

```bash
make dev
```

serves `web/public` from disk at <http://127.0.0.1:8080/>: edit a file and
reload the browser. `?debug=1` exposes the game state as `window.__aa` in the
console. Run `make test` before committing.

Adding a language: copy `web/public/js/i18n/sv.js` to `<code>.js`, translate
the values (keys are the English texts, keep `{placeholders}` and HTML tags),
add it to `LANGS` in `web/public/js/core/i18n.js` and to `Languages` in
`internal/config/config.go`.

## 10. Troubleshooting

| Symptom | Cause and fix |
|---------|---------------|
| `listen tcp …: bind: permission denied` | Ports below 1024 need root or `CAP_NET_BIND_SERVICE`. Use the systemd unit, a port ≥ 1024 or a reverse proxy. |
| `sandbox: landlock unavailable` warning | Old kernel or Landlock disabled. The server still runs; `-sandbox-strict` turns this into an error. |
| No sound | Browsers start audio only after a key press, click or tap: press a key on the start screen. Check the volumes in Settings. |
| `429` when submitting a score | The per-IP rate limit (`-score-rate`, `-score-burst`). Behind a proxy, set `-trusted-proxies` so players are not counted as one address. |
| Game does not appear in the launcher's frame | `-frame-ancestors` must allow the launcher's origin (`*` by default). |
| Scores are not saved | The data directory must be writable by the service user (`/var/lib/arrowsnaxes` when installed). |
| The game is slow on an old phone | *Settings → Game → Graphics quality → Low*. |
