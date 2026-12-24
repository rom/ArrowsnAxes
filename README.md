# ArrowsnAxes

**Darts, axes, knives, arrows and balls: a throwing game for the browser.**

Throw your way through 40 levels in a rainy pub, a tivoli at night, an
amusement park, a neon club, an old barn and a forest target range. Beat
Bjørn the Barnstormer, Madame Lamé and Ingrid Ironeye, then face the Grand
Marshal von Bullseye in the Grand Arena. Every character, venue, prop, tune
and sound effect is generated in the browser: there are no image or audio
files at all.

![Title screen](docs/images/title.jpg)

## Features

* **Five disciplines, fifteen rule sets.** Darts (Count-Up, Around the
  Clock, 301, 501, Cricket, Shanghai), axe throwing (Classic Ten,
  Killshot), knife throwing (Bullseye Log, Balloon Pop, the spinning Wheel
  of Fate), archery (Target Round at 18–70 m with wind, Shooting Gallery),
  ball games (Hole Board, Can Alley with can physics) and the Pentathlon.
* **Six venues.** Pub, tivoli, amusement park, club, barn and target range,
  each with its own animated details (rain, carousels, fireworks, a ferris
  wheel, lasers, lantern light, wind flags, crowds), plus the Grand Arena.
* **Characters with personality.** A skeleton rig with keyframed poses,
  inverse kinematics, walking, facial expressions, blinking and talking;
  twenty opponents with their own builds, faces, hair, beards, hats and
  outfits, plus a character editor for your own thrower.
* **Cutscenes.** A story intro, boss introductions with title cards and
  spotlights, typewriter dialogue with portraits, and an ending.
* **40-level campaign.** A boss every ten levels and a megaboss at level 40.
  XP, stamina and strength rise with every win; stamina steadies your aim,
  strength widens the sweet spot of the power meter.
* **Six difficulties.** Super easy, easy, normal, hard, super hard and insane.
* **Three camera views.** 3D perspective, first person (FPV) and 2D side
  view, switchable at any time.
* **Music and sound.** A procedural soundtrack with a style per venue, boss
  and megaboss themes and a tune of its own for every level; synthesised
  effects for every hit, miss and cheer.
* **Top 10** per difficulty, kept by the server.
* **Demo mode.** AI against AI through every discipline, boss and view;
  starts from the menu, after a minute of idling or with `-demo`.
* **English and Swedish.** Follows the browser, or pick a flag in the top
  right corner or in Settings.
* **Settings.** Key bindings, six colour
  themes, camera view, graphics quality, volumes, aim sensitivity, reduced
  motion, hints.
* **Plays everywhere.** Keyboard, mouse, gamepad and touch; responsive from
  phones in portrait to 4K TVs.
* **One small Go binary.** Configurable from the command line, a config file
  or the environment (port included), HTTPS with self-signed or Let's
  Encrypt certificates, Linux hardening with Landlock, seccomp, dropped
  capabilities, systemd sandboxing, SELinux and AppArmor.
* **Arcade launcher ready.** Starts and exits cleanly inside
  [rom/arcadelauncher](https://github.com/rom/arcadelauncher).

## Quick start

```bash
make build
```

```bash
./bin/arrowsnaxes
```

Open <http://127.0.0.1:8080/>. Another port, Swedish, hard:

```bash
./bin/arrowsnaxes -port 9000 -lang sv -difficulty hard
```

Demo mode for a kiosk:

```bash
./bin/arrowsnaxes -listen 0.0.0.0 -demo
```

Building needs Go 1.24+. The client is embedded in the binary. Installation
as a hardened service, certificates, configuration and the arcade launcher
entry are in [docs/USAGE.md](docs/USAGE.md).

## Screenshots

### Disciplines and venues

| | |
|---|---|
| ![Darts in the pub](docs/images/darts-pub-3d.jpg) | ![Axes in the barn](docs/images/axes-barn-3d.jpg) |
| Darts: Count-Up in the pub | Axes: Classic Ten in the barn |
| ![Knife wheel at the tivoli](docs/images/knives-wheel-tivoli-3d.jpg) | ![Balloon pop](docs/images/knives-balloons-3d.jpg) |
| Knives: the Wheel of Fate at the tivoli | Knives: Balloon Pop |
| ![Archery in the barn](docs/images/archery-barn-3d.jpg) | ![Darts in the club](docs/images/darts-club-3d.jpg) |
| Archery at 50 m in the barn | Darts: Around the Clock in the club |
| ![Pentathlon](docs/images/pentathlon-arena-3d.jpg) | ![Can alley](docs/images/balls-cans-park-2d.jpg) |
| The Pentathlon in the Grand Arena | Balls: Can Alley at the amusement park (2D) |
| ![Can Alley sudden death](docs/images/balls-cans-sudden-death-3d.jpg) | ![Can Alley tiebreak](docs/images/balls-cans-tiebreak-2d.jpg) |
| Can Alley: level after the last rack, so it's sudden death | Still level after sudden death: nearest the sweet spot wins (2D) |

### Three camera views

| 3D perspective | First person (FPV) | 2D side view |
|---|---|---|
| ![3D](docs/images/knives-wheel-tivoli-3d.jpg) | ![FPV](docs/images/archery-range-fpv.jpg) | ![2D](docs/images/gallery-tivoli-2d.jpg) |

| | |
|---|---|
| ![Darts FPV at the tivoli](docs/images/darts-tivoli-fpv.jpg) | ![Axes 2D on the range](docs/images/axes-range-2d.jpg) |
| Shanghai at the tivoli, first person | Killshot on the range, side view |

### Bosses and cutscenes

| | |
|---|---|
| ![Bjørn the Barnstormer](docs/images/boss-bjorn.jpg) | ![Madame Lamé](docs/images/boss-lame.jpg) |
| Level 10: Bjørn the Barnstormer | Level 20: Madame Lamé |
| ![Megaboss](docs/images/megaboss.jpg) | ![The cast](docs/images/cast.jpg) |
| Level 40: Grand Marshal von Bullseye | Part of the cast |

### Campaign, settings and Top 10

| | |
|---|---|
| ![Level map](docs/images/map.jpg) | ![Level info](docs/images/levelinfo.jpg) |
| The level map with XP, stamina and strength | Boss level briefing |
| ![Character editor](docs/images/character.jpg) | ![Settings](docs/images/settings.jpg) |
| Character editor | Settings |
| ![Themes](docs/images/themes.jpg) | ![Top 10](docs/images/scores.jpg) |
| Six colour themes | Top 10 per difficulty |

### På svenska

| | |
|---|---|
| ![Nivåkarta](docs/images/sv-map.jpg) | ![501 på svenska](docs/images/sv-darts-501.jpg) |
| Nivåkartan | 501 dubbelut på puben |

### Phones, tablets and 4K

| Phone (portrait) | Tablet | 4K TV |
|---|---|---|
| ![Phone](docs/images/phone-portrait.jpg) | ![Tablet](docs/images/tablet.jpg) | ![4K](docs/images/tv-4k.jpg) |

## How to play

Aim with the mouse, arrow keys, stick or a finger. Your aim sways: more
stamina, less sway. Hold **Space** (or the mouse button, gamepad A, the
THROW button) to charge and release in the **green zone**. Axes and knives
must spin right or they bounce off; arrows drift in the wind; cans need a
hard throw, and a level Can Alley match goes to one sudden-death ball each
(then nearest the middle can wins), so it never ends in a draw. **V**
switches the camera, **K** calls a killshot with axes, **Esc** pauses. All
keys can be changed in Settings.

## Documentation

* [docs/USAGE.md](docs/USAGE.md): installation, configuration, certificates,
  systemd, reverse proxies, controls, arcade launcher, troubleshooting
* [docs/DESIGN.md](docs/DESIGN.md): design and architecture of the server
  and the client (rendering, characters, rules, audio, languages, views)
* [docs/SECURITY.md](docs/SECURITY.md): threat model and hardening (CSP,
  Landlock, seccomp, capabilities, systemd, SELinux, AppArmor)

## Project layout

```
cmd/arrowsnaxes/   server entry point
internal/          config, server, scores, sandbox (Go, with tests)
web/public/        the browser client (ES modules, Canvas 2D, WebAudio)
configs/           sample configuration
scripts/           self-signed and Let's Encrypt certificates, installer
deploy/            systemd units, SELinux module, AppArmor profile
docs/              documentation and screenshots
```

## License

See [LICENSE](LICENSE).
