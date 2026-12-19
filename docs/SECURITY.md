# ArrowsnAxes: security

ArrowsnAxes is a single static Go binary that serves a browser game, a
configuration endpoint and a high score list to the network. The browser
does all the game work; the server stores names and scores. This document
gives the threat model and the layers of defence, from the browser down to
the kernel, and how to check each layer. Installation and operation are in
[USAGE.md](USAGE.md), the architecture in [DESIGN.md](DESIGN.md).

## 1. Threat model

| Asset | Threat |
|-------|--------|
| High score list | Forged or absurd scores, spam names, invisible/bidi characters, oversized or malformed JSON, flooding |
| Players' browsers | Stored XSS through a player name, clickjacking, third-party script injection |
| The host | A remotely exploitable bug in the server (Go runtime, net/http, crypto/tls, JSON) leading to code execution, file access, lateral movement or persistence |
| TLS keys | Key theft through a compromised process |
| Availability | Request floods, slowloris, huge headers or bodies, disk filling |

Out of scope: cheating in the browser (the client is fully under the
player's control; the server only applies plausibility limits), network
level denial of service and a malicious administrator.

Design principle: **assume the process will be compromised** and make that
worth as little as possible. The server needs to read its client files
(embedded in the binary), read its certificate, write one JSON file and
answer TCP connections. Every layer below removes something else.

## 2. Layers at a glance

```
 browser   strict CSP (no inline script, no third parties) · nosniff · Permissions-Policy · HSTS
 HTTP      method/size/time limits · per-IP rate limit on scores · strict JSON · input normalisation
 process   user switch (optional) · no_new_privs · Landlock (FS + TCP) · capabilities dropped ·
           seccomp allow list (EPERM or kill) · no core dumps, not dumpable
 service   systemd: ProtectSystem=strict, PrivateUsers, NoExecPaths, SocketBindAllow,
           RestrictAddressFamilies, SystemCallFilter, MemoryDenyWriteExecute …
 MAC       SELinux module arrowsnaxes_t   ·   AppArmor profile arrowsnaxes
```

## 3. Browser and HTTP

**Response headers** (every response):

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:;
  connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self';
  form-action 'self'; frame-ancestors <frameAncestors>
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Cross-Origin-Resource-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(),
  hid=(), interest-cohort=(), gamepad=(self), fullscreen=(self), autoplay=(self),
  accelerometer=(self), gyroscope=(self), screen-wake-lock=(self)
Strict-Transport-Security: max-age=31536000          (HTTPS only)
```

There are no inline scripts, no `eval` and no CDN: every file is embedded
in the binary. Inline *styles* are allowed because the client positions
HUD elements with style attributes; that cannot execute code.

**Framing.** The game is made to be embedded by the
[arcade launcher](https://github.com/rom/arcadelauncher), which serves it
from its own origin through a gateway and rewrites `frame-ancestors` to the
launcher origin. Stand-alone, `frameAncestors` defaults to `*`. If you do
not use a launcher, set it to `'self'` (or `'none'`) to rule out
clickjacking:

```bash
arrowsnaxes -frame-ancestors "'self'"
```

`X-Frame-Options` is deliberately not sent (it cannot express "my
launcher"); `Cross-Origin-Opener-Policy` is not sent because the launcher
talks to the game with `postMessage`.

**Player names** are never interpreted as HTML by the client (text nodes
only). On the server they are normalised: white space collapsed, control
and format characters (including zero-width and bidi overrides) removed,
1–16 printable characters.

**Score API.** `POST /api/scores`:

- only `application/json` (or `text/plain`, what `navigator.sendBeacon`
  sends) is accepted, other content types get 415;
- body at most 4 KiB (413), unknown JSON fields are rejected (400);
- difficulty must be one of the six, level 1–40, discipline
  `[a-z0-9-]{0,24}`, score `0 ≤ score ≤ level × 25 000`;
- token bucket per client IP: `scoreRate` per minute with a burst of
  `scoreBurst` (default 5/min, burst 3), then 429 with `Retry-After`;
- the list is bounded (`maxScores` per difficulty), so the file cannot grow;
- it is written atomically: temp file (0600), `fsync`, `rename`, directory
  `fsync`, under a mutex. A crash never leaves a half-written list.

**Client address.** `X-Forwarded-For` is ignored unless the peer is in
`trustedProxies` (or loopback with `trustProxyHeaders`). Then the
right-most address that is not itself a trusted proxy is used, so a client
cannot spoof its address by prepending entries.

**Limits.** `ReadHeaderTimeout` 10 s, `ReadTimeout` 30 s, `WriteTimeout`
60 s, `IdleTimeout` 120 s, `MaxHeaderBytes` 32 KiB. Static files: only `GET`
and `HEAD`, no directory listings, no dot-files, paths are cleaned.

**TLS.** TLS 1.2 minimum with Go's default (modern, AEAD-only) cipher
suites. The certificate is held in memory and replaced on `SIGHUP`;
a failed reload keeps the old certificate. `httpRedirectPort` answers plain
HTTP only with a 301 to HTTPS.

## 4. The process sandbox

`internal/sandbox` confines the server from the inside once all listeners
are open, the certificate is loaded and the score file is read. Order:

1. **User switch** (`-user`, `-group`): only when started as root, e.g. to
   bind port 443 without systemd. Supplementary groups are cleared, then
   gid and uid are set and it is verified that root cannot be regained.
2. **No core dumps**: `RLIMIT_CORE=0` and `PR_SET_DUMPABLE=0` (also blocks
   `ptrace` attach by same-uid processes and hides `/proc/<pid>/mem`).
3. **`PR_SET_NO_NEW_PRIVS`** on every thread: no setuid binaries or file
   capabilities can ever raise privileges (and is required for 4 and 6).
4. **Landlock** (kernel ≥ 5.13, uses the highest ABI the kernel offers):
   - read only: `webDir` (if set), the directories of `tlsCert` and `tlsKey`
     (directories, so renewals that replace the files keep working),
     `/etc/localtime`, `/usr/share/zoneinfo`;
   - read/write: `dataDir`;
   - everything else, including `/etc/passwd`, `/proc/self/..` beyond what
     is already open, and every executable, is invisible;
   - ABI ≥ 4: TCP `bind` only on `port` and `httpRedirectPort`, TCP
     `connect` on nothing (no outbound connections, no reverse shells);
   - ABI ≥ 6: abstract unix sockets and signals scoped to the process.
5. **Capabilities**: ambient set cleared, bounding set emptied (as far as
   `CAP_SETPCAP` allows), effective/permitted/inheritable set to zero.
6. **seccomp-bpf allow list**, synchronised to all threads (`TSYNC`):
   - wrong architecture → kill; x32 ABI → denied;
   - about 160 system calls (amd64; fewer on arm64) the Go runtime, `net/http`, `crypto/tls` and the
     score store need (memory, futex, epoll, sockets, `openat`, `renameat`,
     `fsync`, …) are allowed; `clone3` returns `ENOSYS` so the runtime uses
     `clone`;
   - everything else (`execve`, `ptrace`, `mount`, `bpf`, `setuid`,
     `unshare`, `io_uring_*`, `keyctl`, module loading, `prctl`,
     `seccomp`, Landlock, …) fails with `EPERM`, or kills the process with
     `seccompAction: "kill"` (recommended once you have seen it run on your
     kernel).

Mechanisms the kernel lacks are reported as warnings and skipped, unless
`sandboxStrict` is set (the systemd unit sets `-sandbox-strict`). The
sandbox needs a cgo-free binary (`make build` sets `CGO_ENABLED=0`),
because per-thread attributes are applied with `syscall.AllThreadsSyscall`.

**Verify:**

```bash
journalctl -u arrowsnaxes | grep "sandbox applied"
# sandbox applied userSwitched=false noNewPrivs=true landlockABI=6 capsDropped=true seccomp=true
grep -E 'NoNewPrivs|Seccomp|Cap(Eff|Prm|Bnd|Amb)' /proc/$(pidof arrowsnaxes)/status
# NoNewPrivs: 1   Seccomp: 2   CapEff/CapPrm/CapAmb: 0000000000000000
```

`go test ./internal/sandbox` applies the whole sandbox in a child process
and checks that writing the data directory and renaming in it works, that
other files are hidden, that `execve` and `setuid` fail and that threads
and sockets still work.

## 5. systemd

`deploy/systemd/arrowsnaxes.service` adds an outer, independent layer
(`systemd-analyze security arrowsnaxes.service` scores it about **1.3 OK**):

| Setting | Effect |
|---------|--------|
| `User=arrowsnaxes`, `PrivateUsers=yes`, `SecureBits=noroot-locked` | unprivileged, in a user namespace with no mapping for other users |
| `CapabilityBoundingSet=`, `AmbientCapabilities=`, `NoNewPrivileges=yes` | no capabilities (see the comment for `CAP_NET_BIND_SERVICE`) |
| `ProtectSystem=strict`, `ReadWritePaths=/var/lib/arrowsnaxes`, `ReadOnlyPaths=/etc/arrowsnaxes` | the whole file system is read only except the state directory |
| `ProtectHome`, `PrivateTmp`, `PrivateDevices`, `DevicePolicy=closed`, `InaccessiblePaths=…` | no home directories, own `/tmp`, no device nodes |
| `NoExecPaths=/`, `ExecPaths=/usr/local/bin/arrowsnaxes` | nothing else can be executed |
| `ProtectProc=invisible`, `ProcSubset=pid` | other processes are invisible |
| `ProtectKernel{Tunables,Modules,Logs}`, `ProtectControlGroups`, `ProtectClock`, `ProtectHostname` | kernel interfaces read only / unavailable |
| `RestrictNamespaces`, `RestrictRealtime`, `RestrictSUIDSGID`, `LockPersonality`, `MemoryDenyWriteExecute` | no namespaces, no RT scheduling, no W+X memory |
| `RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX`, `SocketBindDeny=any` + `SocketBindAllow=` | only IP sockets, only the configured ports |
| `SystemCallArchitectures=native`, `SystemCallFilter=@system-service ~@privileged …` | a second, coarser syscall filter (re-allows only what the inner sandbox needs to install itself) |
| `UMask=0077`, `LimitCORE=0`, `TasksMax`, `MemoryMax`, `CPUQuota`, `LimitNOFILE` | private files, no cores, bounded resources |
| `IPAddressDeny/Allow` (commented) | optionally restrict which networks may connect |

**Verify:** `systemd-analyze security arrowsnaxes.service`.

## 6. SELinux and AppArmor

`deploy/selinux/` is a policy module (`deploy/selinux/build.sh`, needs
`selinux-policy-devel`). The server runs as `arrowsnaxes_t`; it may bind
`arrowsnaxes_port_t` (8080, 8443 by default) and `http_port_t` (80, 443),
read `arrowsnaxes_etc_t` and `arrowsnaxes_cert_t`, and manage
`arrowsnaxes_var_lib_t`. It has no `execute` and no `name_connect`
permission.

```bash
ps -eZ | grep arrowsnaxes_t
ausearch -m AVC -c arrowsnaxes        # should be empty
```

`deploy/apparmor/usr.local.bin.arrowsnaxes` is the equivalent profile for
Debian/Ubuntu/SUSE: read the configuration, certificates and time zones,
write only `/var/lib/arrowsnaxes`, `deny /** x`, no ptrace, no mount.

```bash
aa-status | grep arrowsnaxes
```

`scripts/install.sh` loads whichever of the two the system uses.

## 7. Certificates and files

| Path | Owner / mode | Notes |
|------|--------------|-------|
| `/usr/local/bin/arrowsnaxes` | root 0755 | not writable by the service |
| `/etc/arrowsnaxes/config.json` | root:arrowsnaxes 0640 | |
| `/etc/arrowsnaxes/tls/privkey.pem` | root:arrowsnaxes 0640 | replaced atomically by the cert scripts |
| `/var/lib/arrowsnaxes/scores.json` | arrowsnaxes 0600 | directory 0700 |

`scripts/gen-selfsigned.sh` creates a private CA (reused across renewals)
and an ECDSA P-256 server certificate valid 397 days; `scripts/letsencrypt.sh`
uses certbot (or acme.sh) and installs a deploy hook that copies the
renewed files atomically and sends `SIGHUP`. The
`arrowsnaxes-certs-reload.path` unit does the same for any other process
that replaces `fullchain.pem`.

## 8. Reporting

Please report vulnerabilities privately to the repository owner rather
than in a public issue.
