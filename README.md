# Chess Review Studio

A local editor that turns a source clip into a chess-review-style commentary video:
animated move cards for the ten chess.com-style move flavours plus a sharp # Checkmate
finish, original move-made sounds, an evaluation bar, a player HUD, typing keyboard
clicks and a Game Review card. Preview everything live, then
export a 720p or 1080p MP4 with ffmpeg. It runs in the browser from source and is
available as an alpha desktop app for macOS, Windows and Linux.

![Chess Review Studio editor](docs/screenshots/editor.png)

## Demo

**Studio Demo — Walt vs Jesse** · 55.2 s · 1280×720 · 60 fps

**[▶ Download the rendered MP4](projects/studio-demo-walt-vs-jesse/exports/studio-demo-walt-vs-jesse-720p.mp4)**

![Move card and HUD](docs/stills/demo-move4.png)
![Game Review card](docs/stills/demo-review.png)

The demo uses a 26.6 s excerpt from *Breaking Bad*. See [Footage and attribution](#footage-and-attribution).

## Desktop alpha — v0.1.0-alpha.5

[Download from GitHub Releases](https://github.com/joonanykanen/chess-review-studio/releases/tag/v0.1.0-alpha.5).
The installers include Electron, Node, ffmpeg and ffprobe, so there is nothing else to install.

| Platform | Installer |
|---|---|
| macOS Apple Silicon | [Chess-Review-Studio-0.1.0-alpha.5-mac-arm64.dmg](https://github.com/joonanykanen/chess-review-studio/releases/download/v0.1.0-alpha.5/Chess-Review-Studio-0.1.0-alpha.5-mac-arm64.dmg) |
| macOS Intel | [Chess-Review-Studio-0.1.0-alpha.5-mac-x64.dmg](https://github.com/joonanykanen/chess-review-studio/releases/download/v0.1.0-alpha.5/Chess-Review-Studio-0.1.0-alpha.5-mac-x64.dmg) |
| Windows x64 | [Chess-Review-Studio-0.1.0-alpha.5-win-x64.exe](https://github.com/joonanykanen/chess-review-studio/releases/download/v0.1.0-alpha.5/Chess-Review-Studio-0.1.0-alpha.5-win-x64.exe) |
| Linux x64 | [Chess-Review-Studio-0.1.0-alpha.5-linux-x86_64.AppImage](https://github.com/joonanykanen/chess-review-studio/releases/download/v0.1.0-alpha.5/Chess-Review-Studio-0.1.0-alpha.5-linux-x86_64.AppImage) |

[SHA-256 checksums](https://github.com/joonanykanen/chess-review-studio/releases/download/v0.1.0-alpha.5/SHA256SUMS.txt)

**This is an unsigned, unnotarized alpha — scary OS warnings are expected.**
macOS: right-click the app → **Open**, then confirm (or allow it under System Settings →
Privacy & Security). Windows: on the SmartScreen warning choose **More info → Run
anyway**. Linux: make the AppImage executable (`chmod +x`) and run it; if FUSE is
missing, use `--appimage-extract-and-run`. The app stores writable projects in your OS
user-data folder and copies the bundled demo there on first launch. It has no
auto-update; this is early alpha software, so keep backups.

## Run locally

Requirements: Node.js 20+ and `ffmpeg` / `ffprobe` on your `PATH`.

```bash
npm install
npm start       # http://127.0.0.1:7878 — opens your browser
```

`npm run serve` starts without opening a browser. Set `PORT` to use another port. On
macOS, double-click `start.command`. The server binds to 127.0.0.1 only; projects and
exports stay in this folder.

## Highlights

- Drop in a clip and add move annotations with classification colours, badges,
  headings, commentary, eval changes and optional keyboard clicks.
- A separate **# Checkmate** finish marker: a small sharp # beside the winning
  player's HUD name and # appended to the notation. It is not one of the ten
  move-quality classes and is not counted in the Game Review. Its eval result is # —
  the bar fills for the mating side and the numeric Eval after move field is disabled.
- **Dim clip** adds a black layer over the source only — useful on bright footage so
  the evaluation bar and HUD stay readable.
- **Move-made sounds** extracted from the reference analysis, with per-class effects,
  plus a per-move reading pause you can set independently of Duration.
- **Typing freezes** hold the source and mute dialogue for each typewriter reveal,
  then add an extra pause before resuming. A **Game Review** card can freeze the final
  frame for a silent outro.
- Live WYSIWYG preview, draggable cards and badges, timeline, generated waveform and
  the same timing plan in preview and export.
- One-click 1280×720 or 1920×1080 MP4 export via ffmpeg; command-line export is also
  available.
- No cloud, no accounts, no build step.

## Documentation

- [**Full guide**](docs/GUIDE.md) — workflow, field reference, timing model, data model,
  keyboard shortcuts, CLI, tests and known limitations.
- [Text-only 13-move reference dataset](docs/reference/breaking-bad-walt-vs-mike.project.json)
  — no footage; kept for study and regression tests.
- [Credits and licenses](CREDITS.md).

```bash
npm test                                  # 15 offline checks
npm run render -- studio-demo-walt-vs-jesse   # CLI export; see the guide
```

## Footage and attribution

The demo is built from a **26.6-second excerpt** of *Breaking Bad*, taken from the
reference video [“Walt Outplays Mike Analysed like Chess | Breaking Bad”](https://www.youtube.com/watch?v=Ef3MhXWWaWA)
by [**Analysed Like Chess**](https://www.youtube.com/@analysedlikechess).

- *Breaking Bad* footage, characters and dialogue are the property of Sony Pictures
  Television and their respective rights holders. All rights reserved.
- The reference video's edit, analysis and original overlays are the work of Analysed
  Like Chess.
- The excerpt is included for a non-commercial demonstration and commentary, with
  attribution. There is no affiliation or endorsement, and attribution does not grant a
  license. Replace the excerpt/avatars with material you are allowed to use before
  redistributing a build. Rights-holder requests will be honoured.
- **The full reference video is not included in this repository.** The keyboard click
  samples, the move-made sounds and the text-only reference dataset are the only other
  material derived from it. The Checkmate cue is from the chess.com sounds clip credited
  in [CREDITS.md](CREDITS.md); see that file for the complete notices.
