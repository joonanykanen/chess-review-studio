# Chess Review Studio

A local browser editor that turns a source clip into a chess-review-style commentary
video: animated move cards for ten chess.com-style move flavours, an evaluation bar, a
player HUD, typing keyboard clicks and a Game Review card. Preview everything live,
then export a 720p or 1080p MP4 with ffmpeg.

![Chess Review Studio editor](docs/screenshots/editor.png)

## Demo

**Studio Demo — Walt vs Jesse** · 55.2 s · 1280×720 · 60 fps

**[▶ Download the rendered MP4](projects/studio-demo-walt-vs-jesse/exports/studio-demo-walt-vs-jesse-720p.mp4)**

![Move card and HUD](docs/stills/demo-move4.png)
![Game Review card](docs/stills/demo-review.png)

The demo uses a 26.6 s excerpt from *Breaking Bad*. See [Footage and attribution](#footage-and-attribution).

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
npm test                                  # 11 offline checks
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
  samples and the text-only reference dataset are the only other material derived from
  it. See [CREDITS.md](CREDITS.md) for the complete notice.
