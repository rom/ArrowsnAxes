# ArrowsnAxes: design and architecture

ArrowsnAxes is a throwing game for the browser: darts with six rule sets,
axe throwing, knife throwing, archery and ball games, played as a 40-level
campaign against a cast of characters, with bosses at levels 10, 20 and 30
and a megaboss at level 40. A small Go server delivers the game and keeps
the Top 10. Everything you see and hear is generated at run time: there is
not a single image, font or audio file in the client.

This document describes how the pieces fit together. Installation and
operation are in [USAGE.md](USAGE.md), hardening in [SECURITY.md](SECURITY.md).

## 1. Overview

```
 ┌───────────────────────── browser ─────────────────────────┐
 │ index.html ─ js/main.js (loop, scenes, campaign, demo)     │
 │   ├─ core/   store · input · audio · i18n · util           │
 │   ├─ art/    character rig · cast · venues · props · paint │
 │   ├─ game/   levels · rules · match · cinematic            │
 │   ├─ ui/     DOM menus, settings, HUD                      │
 │   └─ i18n/   sv.js (English is the source language)        │
 │ Canvas 2D (all graphics) · WebAudio (all sound)            │
 └───────────────▲───────────────────────────────▲────────────┘
     GET / (embedded files)          GET/POST /api/scores, GET /api/config
 ┌───────────────┴───────────────────────────────┴────────────┐
 │ arrowsnaxes (Go, one static binary)                        │
 │   cmd/arrowsnaxes  flags → config → sandbox → serve        │
 │   internal/config  defaults < file < env < flags           │
 │   internal/server  routes, security headers, rate limits   │
 │   internal/scores  validated Top 10 per difficulty (JSON)  │
 │   internal/sandbox Landlock · seccomp · caps · no_new_privs│
 │   web/             go:embed of web/public                  │
 └────────────────────────────────────────────────────────────┘
```

Design goals, in order:

1. **Looks and feels like a finished game.** Animated characters with faces
   and expressions, lively venues, cutscenes, music for every level.
2. **Runs anywhere.** One binary, no runtime dependencies, no build step for
   the client, no CDN. Phones, tablets, desktops and 4K TVs. Works alone or
   inside the [arcade launcher](https://github.com/rom/arcadelauncher).
3. **Small attack surface.** The server is little more than a file server
   with one write endpoint; see [SECURITY.md](SECURITY.md).

## 2. Server

| Package | Responsibility |
|---------|----------------|
| `cmd/arrowsnaxes` | Parses configuration, opens listeners (HTTP, optional HTTPS and an HTTP→HTTPS redirect), optionally drops to an unprivileged user, applies the sandbox, serves until SIGINT/SIGTERM, reloads the TLS certificate on SIGHUP. |
| `internal/config` | One `Config` struct. Each field carries its JSON key, flag name and help text in struct tags, so the config file, the `ARROWSNAXES_*` environment variables and the flags can never drift apart. Validation rejects out-of-range values with a clear message. |
| `internal/server` | `net/http` mux: `/healthz`, `/api/config`, `/api/scores` (GET/POST) and the static client. Adds the security headers (strict CSP, nosniff, Permissions-Policy, HSTS over TLS), caps body sizes and timeouts, and rate-limits score submissions per client IP (honouring `X-Forwarded-For` only from trusted proxies). |
| `internal/scores` | The Top 10 per difficulty, stored atomically (write to a temp file, fsync, rename) in `<data-dir>/scores.json`. Names are cleaned (whitespace collapsed, control, format and bidi characters removed, length capped); scores must be plausible for the level reached (at most 25 000 per level). |
| `internal/sandbox` | Linux confinement after start-up: `no_new_privs`, Landlock rules for the files and TCP ports the server needs, all capabilities dropped, a seccomp allow list. Other platforms get a no-op. |
| `web` | `//go:embed all:public`: the client is part of the binary. `-web-dir` serves it from disk instead, for development. |

### HTTP API

| Method and path | Purpose |
|-----------------|---------|
| `GET /healthz` | `ok`; used by systemd checks and the arcade launcher. |
| `GET /api/config` | Operator defaults for the client: `title`, `version`, `demo`, `difficulty`, `difficulties`, `startLevel`, `maxLevel`, `musicVolume`, `sfxVolume`, `attractTimeout`, `maxScores`, `language`, `languages`. |
| `GET /api/scores?difficulty=all\|<id>&limit=N` | `{"entries":[{"name","score","level","difficulty","discipline","date"}]}`, best first. `all` merges every difficulty. |
| `POST /api/scores` | Body `{"name","score","level","difficulty","discipline"}`. Answers `{"accepted","rank","entries"}`, `400` for invalid input, `429` when rate limited. |

The score format follows the arcade launcher's convention, so the launcher
can show ArrowsnAxes' Top 10 on its own screens without any glue.

## 3. Client

The client is plain ES modules, loaded directly by the browser: there is no
bundler, framework or transpiler, and nothing is fetched from third parties.

### 3.1 Main loop and scenes (`main.js`)

`requestAnimationFrame` drives one loop with a clamped time step (at most
50 ms, so a background tab does not teleport darts). The loop asks the
active scene to update and draw:

| Scene | Content |
|-------|---------|
| `menu` | A live backdrop that cycles through the venues with idle characters, behind the DOM menus. After `attractTimeout` seconds without input the demo starts. |
| `cutscene` | A `Cutscene` (story intro, boss intros, ending). |
| `match` | A `Match` plus the HUD. |

The canvas is sized to the device pixel ratio and capped at 3840 pixels
wide (1920 at low quality), so a 4K TV gets crisp lines and a phone does
not render more pixels than it can show.

### 3.2 Campaign and levels (`game/levels.js`)

Forty levels, each a combination of **mode** (rule set), **venue**,
**opponent** and parameters (rounds, throws, distance). Opponent skill
rises from 0.25 to 0.95 over the campaign; bosses add 0.1.

| Discipline | Modes | Venues |
|------------|-------|--------|
| Darts | Count-Up, Around the Clock, 301 and 501 double-out, Cricket, Shanghai | pub, club, tivoli, amusement park, barn |
| Axes | Classic Ten, Killshot | barn, target range, amusement park, tivoli |
| Knives | Bullseye Log, Balloon Pop, Wheel of Fate | pub, tivoli, amusement park, club, barn |
| Archery | Target Round (18–70 m, wind), Shooting Gallery | target range, tivoli, amusement park, barn |
| Balls | Hole Board, Can Alley (with can physics) | tivoli, amusement park, pub, club |
| Mixed | Pentathlon (one event of each discipline, medals) | Grand Arena |

| Level | Boss | Special |
|-------|------|---------|
| 10 | Bjørn the Barnstormer (Killshot axes, barn) | Stomps the floor: your aim sways twice as much for a moment. |
| 20 | Madame Lamé (Wheel of Fate, tivoli) | Speeds up the wheel. |
| 30 | Ingrid Ironeye (archery at 50 m, range) | Calls up gusts of wind. |
| 40 | Grand Marshal von Bullseye (Pentathlon, arena) | All of the above. |

**Progression.** Every win raises XP, stamina and strength (+2, or +5 for
a boss) and unlocks the next level. Stamina reduces the sway of your aim and
slows fatigue during a match; strength widens the green zone of the power
meter. A loss costs a life; a boss win gives one back. When the lives are
gone, or after the ending, the final score goes to the Top 10.

**Difficulties** scale aim sway, the width of the green zone, the
opponent's accuracy, the number of lives and the score multiplier:

| Difficulty | Lives | Score × | Aim assist |
|------------|-------|---------|------------|
| Super Easy | 6 | 0.5 | yes |
| Easy | 5 | 0.75 | yes |
| Normal | 4 | 1 | no |
| Hard | 3 | 1.5 | no |
| Super Hard | 3 | 2 | no |
| Insane | 2 | 3 | no |

### 3.3 Rules (`game/rules.js`)

Every mode is a class with the same small interface, so the match flow does
not know which game it is running:

```
startVisit(side)   hit(h, side) → {pts, label, great, bad, bounce, sfx, wait}
afterThrow()       visitOver()   finishVisit(side)   over / win
hudScore(side)     status()      aiAim(side, skill)   perf(side)
update(dt)         settled()     canSpecial() / toggleSpecial()
```

Hit positions are in *target space*: the unit circle of the target face,
+y down. Darts use the regulation board geometry (`DART_R`) with the
standard segment order; 501 includes checkout suggestions; the AI picks
sensible targets per mode (trebles, checkout routes, open cricket numbers,
leading moving ducks). `Pentathlon` wraps five sub-rules and forwards the
interface to the current one.

### 3.4 Match flow (`game/match.js`)

```
intro → aim → throwing → flight → result → (next throw | next visit) … → end → done
```

* **Aim.** The reticle sways with smooth noise. The amplitude depends on
  difficulty, stamina, fatigue (which grows with every throw) and boss
  effects. Keys, gamepad, mouse and touch all steer it; *fine aim* slows
  it down.
* **Power.** Holding *throw* charges a ping-pong meter; release inside the
  green zone. Too weak drops the throw, too hard raises it. Axes and knives
  must also land in the zone to spin right, or they bounce off. The bow
  is drawn and held instead; holding too long makes the arm shake.
* **Flight.** A parabola from the hand to the target with a motion-blurred
  trail, plus wind for arrows. On impact the rule scores the hit; the
  projectile sticks, bounces off or knocks over cans, with particles, a
  score popup and sound.
* **AI.** The opponent aims at `rule.aiAim()` plus Gaussian error that
  shrinks with skill and grows with the player's difficulty setting.

### 3.5 Views

The player chooses the camera in Settings and can switch during a match
(V, gamepad RB or the 👁 button):

| View | Layout |
|------|--------|
| **3D perspective** | Both throwers on the lane in front of the target, a perspective floor and the venue behind. |
| **First person (FPV)** | The target fills the screen. The player's hand and item (or drawn bow) sit in the corner; the opponent waits at the side. |
| **2D side view** | The classic side-on view: throwers on the left, the target side-on on the right, the face of the target in an inset where the reticle lives. |

The rules and the flight model are the same in every view; only the layout
(`Match.layout()`) and the drawing differ.

### 3.6 Characters (`art/character.js`, `art/cast.js`)

Characters are a procedural 2D skeleton drawn with Canvas paths:

* **Rig.** Pelvis, spine, neck and head, two arms and two legs with
  shoulder, elbow, hip and knee joints. Poses are sets of joint angles;
  `Actor.play()` blends between keyframes with easing. Walking uses a cycle,
  feet are placed with 2-bone IK and the bow draw is driven directly.
* **Poses.** Idle breathing, aim, wind-up, release and follow-through for
  each item, bow draw and release, cheer, fist pump, clap, sad, point, shrug,
  hands on hips, boss stomp.
* **Faces.** Eyes with iris, highlight, lids and lashes, eyebrows, nose,
  mouth shapes for smile, grin, frown, shock, smug and talk, blinking and
  lip movement while speaking. Expressions change with hits and misses.
* **Look.** Body build (height, girth, shoulders), skin, 14 hair styles,
  facial hair, hats from caps to a crown, glasses, monocle, eyepatch,
  garments (shirts, vests, jackets, suits, corsets, armour, fur) with
  patterns (plaid, stripes, dots), capes, quivers. Shading uses gradients and
  rim light, so figures read well from a phone to a 4K TV.

`art/cast.js` defines twenty characters, the bosses and the megaboss as data
on top of this rig. The player's own thrower is built from the same data in
the character editor.

### 3.7 Venues and props (`art/venues.js`, `art/props.js`)

Each venue has a static layer that is rendered once per size and cached in
an off-screen canvas: wood textures, walls, the lane, the skyline. On top
of it goes an animated layer: flickering lamps, rain on the pub window, the
tivoli carousel and string lights, fireworks, the ferris wheel and roller
coaster, club lasers and disco ball, barn lantern and light shafts, wind
flags and birds on the range, torches and crowds in the arena.

Props are drawn the same way: a dartboard in a cabinet with chalk scores,
axe boards with killshot dots, the knife log, FITA archery faces, the knife
wheel with its straw dummy, balloon boards, the shooting gallery, the hole
board and can pyramids.

### 3.8 Cutscenes (`game/cinematic.js`)

The story intro, the four boss intros and the ending are cutscenes: letterbox
bars, a slow camera push-in, characters walking on, a boss title card
under a spotlight with a flash, then typewriter dialogue with portraits.
Space or tap advances, Esc or Tab skips; the demo plays them automatically.

### 3.9 Audio (`core/audio.js`)

All sound comes from WebAudio nodes: no samples.

* **Effects** are synthesised: dart thuds, wooden thunks, metal clangs,
  bowstring twang, balloon pops, cans, crowd cheers and groans, fanfares,
  the typewriter tick in cutscenes.
* **Music** is a small sequencer with a style per venue (pub folk, tivoli
  waltz, amusement park march, club four-on-the-floor, barn hoedown, range
  ambient), one for boss fights and one for the megaboss. Each level seeds
  its own melody and arrangement, so every level has its own tune.
* A compressor and a convolution reverb glue it together; music and effects
  have separate volumes.

### 3.10 Input (`core/input.js`)

Actions (aim up/down/left/right, throw, special, fine aim, view, pause,
skip) are rebindable, two keys each, in Settings. Gamepads are polled
through the Gamepad API (stick/D-pad aim, A or RT throw, X special, RB view,
Start pause); mouse and touch aim directly. Menus are navigable with keys
and gamepad as well as pointer.

### 3.11 Settings and storage (`core/store.js`)

Settings (name, language, theme, difficulty, view, quality, volumes, keys,
character look, accessibility options) and campaign progress live in
`localStorage`. Operator defaults come from `/api/config`; URL parameters
`?demo=1`, `?difficulty=…` and `?lang=…` override them. If the server is
unreachable, scores fall back to a local list.

### 3.12 Languages (`core/i18n.js`, `i18n/*.js`)

English is the source language. Every user-facing string passes through
`t()`, which looks it up in the active language's dictionary and falls back
to English; placeholders such as `{n}` are filled in at run time:

```js
t('Round {n} / {max}', { n: 2, max: 4 })   // "Runda 2 / 4" in Swedish
```

Data tables (mode names and rules text, venues, difficulties, character
titles, boss dialogue) keep their English text and are translated where they
are shown. Numbers are formatted for the language (`fmt`).

| Language | File |
|----------|------|
| English | (source strings) |
| Svenska | `web/public/js/i18n/sv.js` |

The language is chosen in Settings (default: follow the browser), by the
`-lang` server option or with `?lang=sv`. To add a language, copy `sv.js`,
translate the values and add it to `LANGS` in `core/i18n.js`.

### 3.13 Responsive layout

The DOM UI scales with one CSS unit, `--u = clamp(9px, 1.05vmin, 40px)`, so
the same layout works on a phone and a 4K TV; media queries rearrange the
HUD and menus in portrait. The canvas layouts compute positions from the
viewport for landscape and portrait in each view. Touch devices get an
on-screen THROW button (and KILLSHOT where it applies); phones vibrate on
impacts if allowed.

### 3.14 Demo mode

The demo plays AI against AI across a shuffled set of levels, all
disciplines, bosses and views, cutscenes included. It starts from the title
menu, after `attractTimeout` seconds of inactivity, with `-demo` on the
server or `?demo=1`. Any key, click or tap returns to the title.

## 4. Arcade launcher integration

ArrowsnAxes follows the contract of
[rom/arcadelauncher](https://github.com/rom/arcadelauncher):

* **Start.** The launcher runs `arrowsnaxes -listen {address} -port {port}
  -data-dir {data} -trusted-proxies 127.0.0.1/32,::1/128`, waits for
  `/healthz`, then shows the game in a frame. `frame-ancestors` in the CSP
  allows that (`-frame-ancestors`).
* **Running inside the launcher.** The client notices it is framed and
  adds *Exit to arcade* to the title and pause menus. Keyboard, gamepad
  (`nativeGamepad`) and touch work as in the browser.
* **Exit.** *Exit to arcade* stops the music and posts
  `{source: 'arcade-bridge', type: 'exit', game: 'arrowsnaxes'}` to the
  parent window. Holding Esc, handled by the launcher's bridge, works as
  well. The server stops cleanly on SIGTERM.
* **Scores.** The launcher reads `/api/scores?difficulty=all` and can submit
  through `/api/scores`.

The catalog entry is in [USAGE.md](USAGE.md#8-arcade-launcher).

## 5. Source layout

```
cmd/arrowsnaxes/          entry point
internal/config/          configuration (+ tests)
internal/server/          HTTP server and API (+ tests)
internal/scores/          high score store (+ tests)
internal/sandbox/         Landlock, seccomp, capabilities (+ tests)
web/web.go                go:embed of the client
web/public/               the client
  index.html, manifest.webmanifest, css/style.css, img/icon.svg
  js/main.js
  js/core/                store, input, audio, i18n, util
  js/art/                 paint, character, cast, venues, props
  js/game/                levels, rules, match, cinematic
  js/ui/ui.js
  js/i18n/sv.js
configs/arrowsnaxes.json  sample configuration
scripts/                  certificates and installation
deploy/                   systemd, SELinux, AppArmor
docs/                     this documentation and screenshots
```
