# Chess Review Studio — detailed guide

> This is the detailed operator guide. For the short project overview, see the
> repository [README](../README.md).

# Chess Review Studio

A local editor that turns any source clip (with audio) into a chess-review-style
commentary video: animated move cards for every chess.com-style move flavour, a
reference-style typing freezes with keyboard clicks, an evaluation bar, player HUD,
a Game Review card, and a one-click 720p/1080p MP4 export — with a live preview and a
draggable overlay editor.

![Chess Review Studio editor](screenshots/editor.png)

The included clean demo is 55.2 seconds long (a 26.6 s source excerpt plus four
typing freezes, 1.4 s extra pauses after each typing cycle, and a 4.2 s frozen Game
Review outro) and renders in about 18 seconds on this machine:

**[▶ Studio Demo — Walt vs Jesse (720p60 MP4)](../projects/studio-demo-walt-vs-jesse/exports/studio-demo-walt-vs-jesse-720p.mp4)**

![Move card and HUD](stills/demo-move4.png)
![Game Review card](stills/demo-review.png)

---

## Quick start

Requirements:

- Node.js 20 or newer (tested with Node 24)
- `ffmpeg` and `ffprobe` on your `PATH` (tested with ffmpeg 7.1.1)
- A current desktop browser (Chrome/Edge recommended; Safari and Firefox work too)

```bash
cd chess-review-studio
npm install
npm start          # serves http://127.0.0.1:7878 and opens your browser
```

On macOS you can also double-click **`start.command`** in the project folder.
`npm run serve` starts without opening a browser. The server only listens on
`127.0.0.1`; use `PORT=7879 npm start` if 7878 is taken.

The studio loads the most recently opened project, or the first project in the list.
The included **Studio Demo — Walt vs Jesse** is the showcase. A text-only copy of the
13-move reference card data lives in `docs/reference/`; the full reference video is not
included (see [Included projects and reference data](#included-projects-and-reference-data)).

---

## Desktop app (alpha)

Desktop builds wrap the same local server and UI in Electron. Installers bundle
Electron, Node and `ffmpeg`/`ffprobe`, so end users do not need Node or ffmpeg installed.
Download links live in the [README](../README.md) and the GitHub Releases page.

- Run from source after `npm install`: `npm run desktop` (downloads the Electron runtime
  on first use). `npm run desktop` can only download Electron; the build workflow and
  `electron-builder` fetch their own copies.
- Writable projects live in the OS user-data folder instead of the repository — on macOS,
  for example, `~/Library/Application Support/Chess Review Studio/projects`. The bundled
  demo is copied there on first launch. Set `CRS_DATA_DIR=/some/path` to override it
  (useful for tests).
- Build locally into `release/` (ignored by git): `npm run dist:mac`, `npm run dist:win`
  or `npm run dist:linux`. The **Desktop build** GitHub Actions workflow builds all four
  targets on demand: macOS Apple Silicon, macOS Intel, Windows x64 and Linux x64.
- **Alpha builds are unsigned and not notarized.** macOS Gatekeeper will warn: right-click
  the app → Open on first launch, or allow it under System Settings → Privacy & Security.
  On Windows, SmartScreen may say “Windows protected your PC”: More info → Run anyway.
  On Linux, `chmod +x` the AppImage; if FUSE is unavailable, run it with
  `--appimage-extract-and-run`.
- The unsigned alpha bundles also include GPL-licensed ffmpeg/ffprobe binaries; see
  [CREDITS.md](../CREDITS.md) for third-party notices before redistributing a build.

---

## What it can do

- **All ten move flavours** — Brilliant, Great, Best, Excellent, Good, Book,
  Inaccuracy, Mistake, Miss, Blunder — each with its own colour, glyph and automatic
  move symbol (`!!`, `!`, `?!`, `?`, `×`, `??`).
- **Checkmate finish** — a separate `#` marker, not a move-quality classification:
  the notation gets `#`, a small sharp # tile appears beside the winner's HUD name,
  and the Game Review counts stay exactly as they were.
- **Dim clip** — an optional black layer over the source only, to keep a bright clip
  from washing out the evaluation bar and HUD.
- **Read pauses per move** — each annotation can override the default post-typing
  freeze. If the pause outlasts the card's Duration, the card automatically stays
  visible through the freeze.
- **Move-made sounds** — the original sounds from the reference analysis, played at
  card start before typing. Book, Good, Best and Excellent use the side-specific
  standard piece tick; Great, Brilliant, Mistake, Inaccuracy and Blunder each have
  their own effect, and Checkmate uses the chess.com CHECKMATE cue.
- **Per-move editor** — time, duration, side, move number, actor, notation, custom
  title, commentary, “Better was …”, tag, evaluation-after-move, card width, gift
  (sacrifice) sub-badge, keyboard clack on/off and precise badge/card positions.
- **Automatic card typography** — titles are generated from the notation and the move
  class (“Downstairs is best”), subtitles look like `2... Mike · Allows The Call??`,
  and the move symbol can be switched off per move.
- **Live preview** — the source video, HUD, move cards, typing freezes and Game Review card
  are composited live exactly as they will be exported; typewriter text reveal, eval
  animation, fades, gift mark and card dim are all WYSIWYG.
- **Typing freezes** — at every move the source video freezes and its dialogue mutes for
  the whole typewriter reveal, then holds for an extra post-typing pause (1.2 s by
  default, 1.4 s in the demo) before resuming. Keyboard clicks follow the typing. A chip
  in the transport reads “Typing” during the reveal and “Pause” during the extra hold.
- **Typing keyboard clicks** — the keyboard sound can run as a typing train while the
  commentary reveals, or as one/two deliberate clacks per move.
- **Placement by dragging** — while paused on an annotation, drag its round badge or its
  text card directly in the preview. Dashed guides show the full card extent even while
  the text is still typing in. Position fields are also available in the Move inspector.
- **Timeline** — generated audio waveform, coloured move bars, review marker, playhead,
  drag-to-retime move bars, click/drag-to-seek, time labels, and transport controls.
- **Evaluation bar** — a Lichess-style win-probability bar that animates after each move
  from your “Eval after move” value; White perspective, leader label on the leading
  side of the bar.
- **Game Review card** — automatically counts every move class per side, shows the
  accuracy badges you enter, optional dim overlay, editable title and optional footer,
  and a draggable centre position. It can hold the last frame as a frozen, silent outro.
- **Audio** — source audio plus keyboard clicks. Master clack on/off, clack level,
  single/double/typing style, per-move clack switches, and a “Test clack” button that
  auditions the selected style. Clacks are mixed into the exported MP4 and also play in
  the preview.
- **Keyboard sound in the preview** — the preview runs the same deterministic typing
  schedule as the export, including during typing freezes; no separate asset pipeline.
  Clicks are decoded once and played through Web Audio rather than spawning a fresh
  media element per click, which keeps Safari's preview smooth.
- **New project flow** — drag-and-drop or click-to-upload a video; upload progress is
  shown; the Game Review card is placed at the clip end on a frozen last frame for a
  4 s hold (editable). New projects start with typing freezes and typing keyboard
  clicks enabled.
- **Projects** — every project is a folder with plain JSON; autosave plus a visible
  **Save now** button and a save-on-close fallback, rename, notes, delete, project
  switcher, avatars for White/Black, optional HUD name plates.
- **Local export** — H.264/AAC MP4, 1280×720 or 1920×1080, 24/30/60 fps, CRF 14/16/20;
  background job with live progress, cancel and a download link.
- **No cloud, no accounts** — projects, media and exports live under `projects/` next
  to the server.

---

## A 60-second workflow

1. **New project.** Click **+ New**, give the project a name and choose the source clip.
   MP4 (H.264/AAC) previews everywhere; MOV/WebM/MKV usually work in current browsers.
2. **Find a line.** Click the waveform or drag the playhead. The burned-in subtitles (if
   the source has them) and the waveform make dialogue timing easy.
3. **Add move.** Park the playhead just after the line you are annotating has finished
   and press **Add move**. The new annotation is created at the playhead with the next
   side/move number, selected automatically. Put the card after its dialogue, not
   before it.
4. **Describe it.** Pick a classification, type the notation and commentary, and
   optionally a “Better was …” line and a tag. Leave the title empty to auto-generate
   it. Set the evaluation after the move if the bar should react. With the default
   typing-freeze setting, the source holds and its dialogue drops out while the card
   types in, then for the extra pause before the clip resumes.
5. **Place it.** Pause on the move and drag the badge/card on the preview. Clicking a
   move in the Moves list jumps to a point where its text is fully revealed; **Preview
   move** plays the card from the start, including its typing freeze, typing clicks and
   the extra pause after typing.
6. **Finish with a Game Review.** Open the **Review** tab (or the Game Review button
   below the Moves list), set when the card appears, enter accuracies and adjust title,
   footer (optional — clear it to hide the line), dim and placement. Leave **Freeze the
   final frame under the card** on for a silent frozen outro and set **Game Review hold
   (s)**. Counts are already computed from the moves.
7. **Export.** Press **Export MP4**. A panel shows mixing/rendering progress and turns
   into a **Download MP4** button when finished. The file also stays in
   `projects/<id>/exports/`.

A new project places the Game Review at the end of the source with a 4 s frozen hold;
clear the “Appears at” field to leave the card unplaced, or move it anywhere with
**Set to playhead**. The review hold can be changed or switched off in the Review tab.

New projects also start with **typing freezes on** (the whole typewriter reveal plus an
extra 1.2 s pause) and **Typing** keyboard clicks. Change the freeze under
**Project → Freeze while cards type** and the sound under **Audio → Sound style**.
Timeline, waveform and numeric times stay in **source seconds**; the typing freezes,
extra pauses and Game Review hold are added to the exported video and shown as “+N s”
in the Project tab.

---

## Move annotations in detail

Each move card is built from the fields in the Move inspector. The top-left summary
card shows the title that will appear; the subtitle is always generated.

| Field | Notes |
|---|---|
| Reading pause after typing (s) | Per-move extra freeze after the last character appears. Leave blank to use the project default (Freeze while cards type). If it outlasts Duration, the card extends automatically. |
| Appears at / Duration | `Appears at` is source seconds; `Duration` is how long the card is on screen. `Add move` uses the playhead and a 6.5 s default (clamped to the clip). The typing freeze plus extra pause starts at `Appears at`; keep `Duration` long enough to cover them. |
| Classification | One of the ten move classes, or the separate Checkmate finish; changes colour, glyph, title phrase and move symbol. |
| Side | White or Black. Used for the HUD/Game Review counts and the actor default. |
| Move no. | Text such as `1`, `2`, `1...`; new moves get the next suggested number. |
| Actor | Leave blank to use the player name for the side; type a name to override, e.g. `Jesse` in the reference dataset's “Jesse Runs”. |
| Notation | The move name without punctuation, e.g. `Downstairs`. |
| Title | Leave blank for an automatic title; type anything for a custom title. |
| Commentary | The body text. It types in at the reveal speed and wraps at the card width. |
| Better move | Renders the green “Better was: …” line with the Y badge. |
| Tag | Renders the small pill under the text (e.g. `Forcing Move`, `Hanging Piece`). |
| Eval after move | White-perspective evaluation in pawns. Positive favours White, negative favours Black; blank means the bar keeps its previous value. |
| Card width | 260–560 px in the 1280×720 design space; narrow cards wrap text more. |
| Gift mark | Adds the coral gift sub-badge to the round icon (the reference's brilliant-move style). |
| Keyboard clacks | Per-move mute of the keyboard sound in both preview and export. |
| Move symbol | Appends the class symbol to the notation in the subtitle. |
| Position | Badge X/Y is the circle centre; Card X/Y is the top-left corner. You can also drag on the preview. |

### Automatic titles and symbols

The title is `"<notation> <class phrase>"` unless you type a custom title:

| Class | Phrase | Symbol |
|---|---|---|
| Brilliant | is brilliant | `!!` |
| Great | is a great move | `!` |
| Best | is best | — |
| Excellent | is an excellent move | — |
| Good | is good | — |
| Book | is a book move | — |
| Inaccuracy | is an inaccuracy | `?!` |
| Mistake | is a mistake | `?` |
| Miss | is a miss | `×` |
| Blunder | is a blunder | `??` |
| Checkmate (finish) | is checkmate | `#` |

`Checkmate` is a finish marker rather than a move-quality rating. Its card gets the `#`
notation suffix and a small sharp `#` tile beside the winning player's HUD name instead
of a round classification badge. It is not one of the ten Game Review count rows.
A checkmate is also terminal for the evaluation bar: it fills for the mating side and
shows `#` instead of a decimal, and the **Eval after move** field is disabled/ignored
for that event.

So `Notation: Downstairs`, class Best becomes **“Downstairs is best”** and subtitle
`1... Mike · Downstairs`. `Allows The Call`, class Blunder becomes
`4... Mike · Allows The Call??`. Uncheck **Move symbol** if you want the notation
without punctuation.

---

## Typing freezes

The reference pauses the picture when a move explanation appears. The studio freezes
the source for the **whole typewriter reveal** and then holds an **extra pause after
typing**, controlled by **Project → Freeze while cards type**:

- **On by default.** The default read pause after typing is 1.2 s for new projects
  (1.4 s in the Studio Demo). Each move can override it with its own **Read pause
  after typing (s)** field in the Timing section. The total freeze for a card is
  *typing delay + commentary typing time + read pause*.
- At the card's start the source video is **held on the current frame** and the source
  audio is **muted**. The card types in, keyboard clicks run, and the eval bar animates
  while the scene stays frozen. When the commentary finishes typing, the scene remains
  frozen for the extra pause, then the source and its audio resume from the same point
  while the card stays on screen for whatever remains of its **Duration**.
- The typing time uses the same values the overlay uses: `typing.delay +
  bodyFlowLength / typing.rate`, where `bodyFlowLength` is the body's collapsed
  character flow. If “Typewriter text reveal” is off or the body is empty, there is no
  typing portion and the freeze is just the extra pause.
- The **extra pause is silent**: the dialogue is muted and the typing clicks have
  finished. “Better was …” and the tag finish fading in during it. The keyboard sound
  never overlaps the extra pause for a normal typed body.
- In the preview the transport playhead stays at the source position while the video is
  held, and the chip reads **“Typing”** during the reveal and **“Pause”** during the
  extra hold. **Preview move** starts at the card start (including the freeze);
  **Set to playhead** positions a card's start.
- The export is longer than the source: output duration = source duration + the sum of
  every card's typing freeze and extra pause. Because typing time depends on each card's
  text and reveal speed, the amount varies per card. The Project tab's **Total added to
  final video** shows the sum. The timeline, waveform, event `Appears at` values and the
  Review card time remain in **source seconds**, so place cards against the dialogue
  first.
- Card starts that round to the same output frame share one hold; that hold uses the
  longest typing time and read pause among the cards. Freeze lengths are quantised to
  the project's output frame rate for preview/export consistency.
- Turning the switch off restores a straight source timeline. The project field is the
  default read pause; each card's **Read pause after typing (s)** overrides it. The
  typing portion is derived per card from its text and reveal speed.
- **Duration** is the minimum time the card stays on screen. If the typing freeze plus
  read pause outlasts it, the card automatically extends to cover the hold.

![Typing freeze in the preview](screenshots/pause-preview.png)
![The extra pause after typing finishes](screenshots/pause-after-typing.png)
![Freeze while cards type settings](screenshots/pause-settings.png)

The included demo's first freeze spans output 10.2–15.97 s: it starts after the second
“Did you do it?” line (source 8.75–10.0 s); the commentary finishes typing at about
14.57 s, the extra 1.4 s pause runs to 15.97 s, and dialogue resumes at 15.97 s.

---

## Game Review freeze

The Game Review is the final card. **Review → Freeze the final frame under the card**
is on by default and adds a trailing hold after the source has finished playing:

- The last source frame is held and the audio is silent for **Game Review hold (s)**
  (4.0 s for new projects, 4.2 s in the demo) while the Game Review card stays on
  screen. No keyboard clicks are scheduled during this hold.
- The hold is appended after the source: output duration = source duration + typing
  freezes + extra pauses + Game Review hold. It is not a source-time offset. Set
  **Appears at** to the source end so the card arrives as the clip ends — 26.6 s in the
  demo maps to output 51.03 s, and the output ends at 55.23 s.
- If Appears at is earlier than the end, the card appears at that shifted source time
  while the source keeps playing; the final-frame hold still runs after the source
  ends. For the frozen outro, put Appears at at the end.
- **Preview card** (and clicking the Game Review button) jumps inside the frozen tail
  so the full card is visible. The transport chip reads “Review” during the hold.
- Turn **Freeze the final frame under the card** off to keep the earlier behavior: the
  card appears at its Appears at over the continuing source, with no trailing hold.

![Frozen Game Review](screenshots/review.png)

---

## Evaluation bar

- Stored per move as **Eval after move** and in **Project → HUD → Eval at start**.
- Values are White-perspective pawns and animate over the project's
  **Eval animation** time.
- The bar fill uses the Lichess-style logistic win probability
  `1 / (1 + exp(-0.00368208 × centipawns))`, calibrated to the reference video's
  evaluation bar.
- The number is drawn over the bar at the leading side's end; its text flips
  light/dark automatically when White takes the lead.
- Leave a move's eval blank to let the bar keep its previous value while the move
  card still appears.

---

## Game Review card

- Move counts for both sides are computed from **Side + Classification** of every
  annotation. They cannot drift from the move list.
- Enter the engine accuracy numbers manually (they are not inferred).
- Settings: show/hide, appear time, title, optional footer, White/Black accuracy,
  background dim, and card centre X/Y. The card can also be dragged in the preview
  while visible. Clearing the footer hides the line completely; the demo's footer is
  blank.
- The card appears with a short fade, dims the scene behind it and stays until the
  end of the clip. With the default Game Review freeze, the last frame is held and
  silent for its hold time (see above) so the review is a still outro.
- The ten row icons are drawn from the same vector set used on move badges, so the
  card always shows every possible flavour, even when its count is zero.

---

## Audio, move sounds and keyboard clacks

- **Source audio level** (Audio tab) controls the level of the clip's own audio in the
  preview and export (0–100%). Typing freezes mute the source automatically for the
  whole freeze (typing plus the extra pause), in both the preview and the export. The
  trailing Game Review hold is silent as well.
- **Keyboard clacks** have their own level and a per-project **Sound style**:

  | Style | Behaviour |
  |---|---|
  | **Typing while the text reveals** (default) | One key click at a human-ish cadence while the commentary types. If the commentary is empty or “Typewriter text reveal” is off, a short typing burst covers the freeze instead. |
  | Single key clack | One click as the card appears. |
  | Double clack | Two clicks 85 ms apart. |

- Clicks are enabled globally, have a level control, and can be muted per move with the
  **Keyboard clacks** switch in the Move inspector. **Test clack** auditions the current
  style immediately.
- **Move-made sounds** are enabled by default (`audio.moveSounds.enabled`, level
  `audio.moveSounds.gain`, default 0.7). A sound starts on the card's first frame, before
  typing. The level-matched sound files live in `assets/moves/`: `standard-white.wav` and
  `standard-black.wav` cover Book, Good, Best and Excellent; `great.wav`,
  `mistake.wav`, `inaccuracy.wav` and `blunder.wav` are the individual effects.
  `brilliant.wav` is a balanced layer of the original Brilliant cue and the White
  standard-move tick at equal K-weighted weight, re-normalized to −25.5 LUFS.
  Checkmate uses the chess.com CHECKMATE cue; Miss has no reference sound.
  **Test move sounds** auditions all eight in sequence. The reveal delay for new
  projects is 0.6 s so the longest sound ends before typing starts. All eight files are
  level-matched to −25.5 LUFS K-weighted (peak below −0.2 dBFS) before the project-level
  move-sound gain.
- The preview runs the **same deterministic schedule** as the export: the click times are
  computed from the shifted card times, the typing speed and the body text, not triggered
  from video frames. In a normal typed card, keyboard clicks cover the typing and stop
  before the extra silent pause; the source audio stays muted until the whole freeze ends.
  No clicks are scheduled during the Game Review hold.
- The bundled ten single-key clicks are cut from the quiet typing moments of the
  reference clip and cleanly isolated (see [CREDITS](../CREDITS.md)). To use your own
  sounds, replace the files `assets/keyboard/clack-01.wav` … `clack-10.wav` with 48 kHz
  WAVs while keeping those names; the exporter picks up every WAV in that folder and the
  preview uses the ten standard names.
- The export decoder can read any source audio; the exported file is always AAC 48 kHz
  stereo (256 kbps by default).
- The demo excerpt's source audio was levelled up by 14 dB during source preparation so
  the dialogue is audible at normal player volumes; keyboard clicks are set below the
  voice peaks. See [Included projects and reference data](#included-projects-and-reference-data).

## HUD name plates

**Project → HUD & animation → Backing plates behind player names** draws two small dark
rounded plates behind the top/bottom player blocks. It is useful when:

- the scene is bright and player names need more contrast, or
- the source clip already has a burnt-in score HUD that you want to cover with the
  studio's own HUD (the demo uses this).

The plates cover the typical 40 px avatar + name block but are not a general
burned-in-overlay remover. The plates are off by default for new projects.

**Project → HUD & animation → Dim clip (black layer)** covers the source with a
black layer only — the HUD and cards stay undimmed. Set it to 0.10 for 10% darkening
on a bright clip; it makes the white share of the left evaluation bar stand out.
`videoDim` is a top-level project field, clamped to 0–0.8.

The evaluation bar itself is opaque, so a burnt-in bar in the same place is covered
whenever the studio HUD is shown. Other burnt-in cartoon/score graphics elsewhere in
the frame will remain visible; use clean footage for those.

---

## Export

Click **Export MP4** in the top bar. The server:

1. snapshots the saved project,
2. inserts a silent gap in the source audio for every typing freeze plus extra pause,
   appends the silent Game Review hold when enabled, and mixes the keyboard clicks (with
   a peak limiter on the whole mix),
3. renders transparent 1280×720 / 1920×1080 overlay frames with Skia on the shifted
   output timeline,
4. holds the source frame for each freeze, appends the held final frame for the Game
   Review hold, concatenates the resulting video timeline, composites the overlay
   frames with ffmpeg, and
5. encodes **H.264 (yuv420p) + AAC** into an MP4 with faststart.

Output settings live in **Project → Output**:

| Setting | Values |
|---|---|
| Resolution | 1280 × 720 (720p) or 1920 × 1080 (1080p) |
| Frame rate | 24, 30 or 60 fps |
| Quality | Maximum (CRF 14), High (CRF 16), Balanced (CRF 20) |

The design space is always 1280×720; 1080p is produced by scaling the overlay layer.
The project video is letterboxed into the 16:9 output.

The render panel shows phase/progress, supports **Cancel**, and ends with a
**Download MP4** link. Only one render runs at a time. The finished file is also kept in
`projects/<id>/exports/<slug>-<width>x<height>-<timestamp>.mp4`; project download links
remain valid for as long as that file exists.

### Command-line export

```bash
npm run render -- studio-demo-walt-vs-jesse
# or to a fixed path:
node scripts/render.js studio-demo-walt-vs-jesse /tmp/my-review.mp4
```

The CLI uses the same renderer, prints throttled progress, and exits non-zero on
failure. `ffmpeg`/`ffprobe` must be installed.

### Source format notes

- The browser preview needs a codec the browser can play. H.264/AAC MP4 is the safe
  choice. Other formats may preview fine in Chrome (WebM, MOV) but can fail in Safari;
  the browser tells nothing before upload, so if the canvas says the source cannot be
  previewed, convert it to H.264 MP4 and create a new project.
- If the browser cannot preview the source, the editor still works: the canvas falls
  back to an overlay-only dark preview, and export still runs through ffmpeg. You will
  not see the footage while positioning, though.
- The Source audio slider tops out at 100% (the browser's media element cannot be
  boosted reliably). If the source dialogue is extremely quiet, level it up in your
  editing tool or with ffmpeg before creating the project.

---

## Included projects and reference data

### Studio Demo — Walt vs Jesse

`projects/studio-demo-walt-vs-jesse/`

- 26.6 s source excerpt from the reference clip (2:50–3:16 in the original), rendered
  to **55.2 s** with four full-typing freezes, 1.4 s extra pauses and a 4.2 s frozen
  Game Review outro, at 1280×720 and 60 fps.
- Four moves, each timed **after** its line and attributed to the character who says it:
  1. **Did You Do It?** (Black/Jesse, Inaccuracy, `1...`) at source 10.2 s (output
     10.2 s). The earlier “Did you do it?” at 2.5–3.75 s is also before it, and the card
     starts after Jesse's second occurrence (8.75–10.0 s).
  2. **I Can't Do It** (White/Walt, Best, `2.`) at source 15.6 s (output 21.37 s),
     after Walt's “I can't, now.” (13.75–15.5 s).
  3. **It's Gonna Have To Be You** (White/Walt, Brilliant, gift mark, `3.`) at source
     18.45 s (output 30.57 s), after Walt's line (17.0–18.4 s).
  4. **No Way, Man** (Black/Jesse, Mistake, `3...`) at source 20.9 s (output 38.9 s),
     after Jesse's “What? No way, man!” (18.5–20.83 s). Walt's explanation then plays
     out to the source end.
- Each card freezes the source for its typing (~4.37 s, ~4.95 s, ~4.48 s, ~5.03 s) then
  its extra 1.4 s pause. The source resumes at output 15.97, 27.72, 36.45 and 45.33 s.
  Typing keyboard clicks follow the text; the extra pause is silent. Holds delay
  dialogue but never skip it.
- After Walt's remaining dialogue plays out to the source end, the Game Review card
  appears at source 26.6 s (output 51.03 s) over the frozen final frame. Its 4.2 s hold
  ends at 55.23 s. Its optional footer is left blank in this demo.
- Accuracies 95.3 (Walt) / 84.7 (Jesse), matching the corrected move record: Walt has a
  Brilliant and a Best, while Jesse has an Inaccuracy and a Mistake. Two-sided HUD
  (White = Walt, Black = Jesse), 60 fps export at 720p.
- The source already had the reference video's burnt-in score HUD, so **Backing plates**
  is enabled to cover it; the original dialogue captions remain part of the footage.
  The chess annotations, eval bar and Game Review card are all newly generated.
- Rendered result:
  [projects/studio-demo-walt-vs-jesse/exports/studio-demo-walt-vs-jesse-720p.mp4](../projects/studio-demo-walt-vs-jesse/exports/studio-demo-walt-vs-jesse-720p.mp4)

### Reference card data (text-only, no footage)

`docs/reference/breaking-bad-walt-vs-mike.project.json`

- A text-only copy of the 13-move card data transcribed from the reference video:
  titles, subtitles, commentary, Better-was lines, tags, eval keyframes, badge/card
  positions and the Game Review record. It is kept for study and as a test fixture.
- Its footage, source audio and avatar crops were removed and are **not** in this
  repository; `video` is null, so it is not loaded as a playable project.
- The reference video and its original analysis/overlays are by
  **Analysed Like Chess** — see [CREDITS.md](../CREDITS.md) for the full attribution and
  rights notice.

---

## Project files and data model

Each project is a folder in `projects/`:

```
projects/<project-id>/
  project.json          # everything in the editor
  media/
    source.mp4          # source clip (name is project.video)
    avatar-*.png        # player avatars
  exports/
    <slug>-1280x720-<timestamp>.mp4
```

`project.json` is plain JSON and is the source of truth. Top-level fields:

```jsonc
{
  "version": 1,
  "id": "studio-demo-walt-vs-jesse",
  "name": "Studio Demo — Walt vs Jesse",
  "notes": "optional project notes shown in the Project tab",
  "video": "source.mp4",             // file inside media/
  "players": {
    "white": { "name": "Walt", "label": "White", "avatar": "avatar-walt.png" },
    "black": { "name": "Jesse", "label": "Black", "avatar": "avatar-jesse.png" }
  },
  "hud": { "show": true, "evalStart": -0.4, "evalAnimation": 1.1, "plates": true },
  "videoDim": 0,                     // 0–0.8 black layer over the source only
  "typing": { "enabled": true, "rate": 36, "delay": 0.2 },
  "freeze": { "enabled": true, "duration": 1.4 },
  "annotations": { "fadeIn": 0.22, "fadeOut": 0.22 },
  "audio": {
    "sourceGain": 1.0,
    "keyboard": { "enabled": true, "gain": 0.55, "mode": "typing" },
    "moveSounds": { "enabled": true, "gain": 0.7 }
  },
  "review": {
    "show": true, "at": 26.6, "title": "Game Review", "footer": "",
    "accuracy": { "white": 95.3, "black": 84.7 },
    "center": { "x": 680, "y": 345 }, "dim": 0.5,
    "freeze": true, "hold": 4.2
  },
  "output": { "width": 1280, "height": 720, "fps": 60, "crf": 16, "preset": "medium", "audioBitrate": "256k" },
  "events": [ /* see below */ ]
}
```

An event:

```jsonc
{
  "id": "d01",
  "at": 10.2,                      // seconds, after its dialogue line
  "dur": 6.8,
  "readPause": 2.5,                  // optional; blank uses project default
  "side": "black",                  // "white" | "black"
  "moveNo": "1...",
  "notation": "Did You Do It",
  "actor": "",                      // optional override; empty = side's player name
  "title": "Did You Do It? is an inaccuracy", // empty/omitted = auto title
  "classification": "inaccuracy",
  "body": "Jesse asks the question instead of making his move. …",
  "betterWas": "Take The Initiative", // optional
  "tag": "Tempo",                   // optional
  "eval": 0.2,                      // optional; null/blank = no bar change
  "width": 426,                     // card width in 1280×720 design px
  "banner": { "x": 738, "y": 112 }, // top-left of the card
  "badge": { "cx": 663, "cy": 160 }, // centre of the round badge
  "sacrifice": false,               // gift sub-badge
  "clack": true,
  "appendSymbol": true              // optional; false hides the ?!/!! suffix
}
```

Times in `events[].at`, `review.at`, and the waveform/timeline are **source seconds**.
For each move card the source is held for the card's typing time (`typing.delay +
bodyFlowLength / typing.rate`) plus `freeze.duration` (the extra pause after typing). The
card, eval and review output times are source plus all preceding freezes and pauses.
`events[].dur` is how long the card is on screen; set it long enough to cover the typing
freeze and extra pause. For the demo, the review at source 26.6 s lands at output
51.03 s.

The review freeze is a **trailing hold**: with `review.freeze` on, the last source frame
is held for `review.hold` seconds after the source ends, with silence, while the Game
Review card stays up. It is appended after the source, not a source-time offset. Set
`review.at` to the source end for the frozen outro (the demo uses 26.6 s and a 4.2 s
hold, ending at 55.23 s). A review.at earlier than the end shows the card earlier over
the continuing source; the final-frame hold still runs after the source ends. The
Game Review footer is optional: clearing the field hides it (the demo leaves it blank).

The server validates ids and media names and serves only files inside the project
folder. Projects can be backed up by copying their folder. The browser remembers the
last opened project id in local storage.

---

## Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Play / pause the source |
| ← / → | Seek 1 s (with Shift: 5 s) |
| Delete / Backspace | Delete the selected move (confirmation shown) |
| Esc | Close the Move inspector (when not in an input/dialog) |
| ⌘/Ctrl + S | Save now (also the Save now button; autosave is already on) |

The transport also has −5 s and +5 s buttons. Clicking a move in the Moves list jumps
to the point where its card is fully revealed; **Preview move** plays the move from its
start so you can watch the typewriter reveal.

---

## Tests

```bash
npm test
```

`scripts/test.js` runs fifteen checks with no browser or external service:

- classification metadata,
- auto titles / subtitle symbols,
- move counts per side for the Studio Demo and the reference dataset,
- evaluation-bar calibration and animation endpoints,
- drawing of every classification glyph (including the Checkmate finish),
- Checkmate stays out of the Game Review counts,
- overlay composition of HUD/move card/Game Review card,
- the per-card typing-freeze plan (typing duration + default pause, per-move
  read-pause overrides, quantisation, shifted overlay/review times and output length),
- demo card order and speaker attribution against the source subtitle end times (each
  card starts after its line and belongs to its speaker; the Game Review follows the
  dialogue),
- the Game Review tail: the final frame is held, the card onset is not shifted past the
  tail, and no keyboard clicks are scheduled there,
- the typing keyboard schedule and per-move clack switches,
- classification-to-move-sound mapping and the extracted sound assets,
- checkmate terminal eval handling (a # result, no numeric eval),
- a full mini end-to-end render through ffmpeg (including a typing freeze and extra
  pause), probing the result for H.264/AAC at 1280×720.

The tests read the Studio Demo in `projects/` and the text-only dataset in `docs/reference/`; keep both when running tests.

---

## Known limitations

- **Burned-in overlays cannot be removed.** The editor composites its overlay on top of
  the source; it does not inpaint or erase pixels. Use clean footage, or the HUD name
  plates to cover a same-position HUD (the Studio Demo uses plates for its burnt-in
  score bug).
- **No built-in trimming, cropping, concatenation, subtitle editor or speech-to-text.**
  The input is one continuous clip; prepare cuts in another tool if you need them. The
  Studio Demo uses a clean 26.6 s source excerpt prepared from the reference clip and
  renders a 55.2 s final video after its typing freezes, extra pauses and review hold.
- **No source replacement in-app.** To change the video for a project, create a new one.
  The project JSON contains the full move data so it can be copied across.
- **Keyboard clicks are bundled** and can only be changed by replacing the WAV files in
  `assets/keyboard/` (keep the ten standard names for preview parity). The bundled
  clicks come from the reference clip; see [CREDITS](../CREDITS.md).
- **The freeze is derived per move.** The typing portion varies with each card's
  commentary and reveal speed; the read pause defaults to the project setting and can be
  overridden per move. The card automatically extends if the hold outlasts Duration.
  Timeline and numeric times stay in source seconds, so the exported file is longer by
  the sum of every freeze, read pause and review hold.
- **The move sounds cover the classes present in the reference.** Book, Good, Best and
  Excellent use the side-specific standard piece tick; Great, Brilliant, Mistake,
  Inaccuracy and Blunder have their own audio. Checkmate has the chess.com CHECKMATE
  cue; Miss has no reference sound.
- **The Game Review freeze is a trailing hold.** The source still plays to its end; only
  then does the held final frame appear for `review.hold` seconds. Put Appears at at the
  end for the clean frozen outro. Turn the checkbox off to use the earlier behavior.
- **Dialogue alignment and speaker attribution are manual.** The demo times were checked
  against the excerpt's burned-in subtitle cues, and its card sides/actors were set by
  hand; the studio does not detect speech or automatically infer who is speaking.
- **Quiet sources aren't automatically normalised.** The source-gain slider is 0–100%.
  Level up very quiet dialogue before import.
- **One render runs at a time**, and rendering uses this machine's CPU; a 4–5 minute
  source takes roughly a minute at 720p on the test machine depending on fps and CRF.
- **No undo/redo history.** Autosave writes the project JSON continuously; use the
  project files for backups.
- **Desktop-oriented UI**, 16:9 project design; output resolutions are the two presets.
- **Local only** — no authentication or network exposure; don't bind it to a public
  interface.
- **Subtitles** are whatever the source already has. The editor doesn't create or style
  captions.

---

## Files and folders

```
chess-review-studio/
├── server.js                 # local HTTP server, APIs, render queue
├── package.json
├── start.command             # macOS double-click launcher
├── README.md
├── CREDITS.md
├── assets/
│   ├── fonts/                # Roboto cuts + OFL license
│   ├── keyboard/             # ten keyboard clack WAVs
│   └── moves/               # extracted move-made sounds by class/side
├── desktop/
│   ├── main.cjs              # Electron shell: local server + BrowserWindow
│   └── build/icon.png        # app icon
├── .github/workflows/desktop.yml  # manual 4-target desktop build
├── shared/                   # browser + Node renderer code
│   ├── classifications.js
│   ├── draw.js
│   ├── render.js
│   └── timeline.js           # typing freezes, shifted times, typing-click schedule
├── lib/
│   ├── node-common.js
│   ├── default-project.js
│   ├── render-engine.js      # Skia frames → ffmpeg, audio mix
│   └── tool-paths.js         # bundled ffmpeg/ffprobe paths when packaged
├── public/                   # editor UI (vanilla ES modules, no build step)
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── favicon.svg
├── scripts/
│   ├── test.js               # npm test
│   ├── render.js             # CLI export
│   └── snapshot.js           # visual QA helper (renders one composite frame)
├── projects/
│   └── studio-demo-walt-vs-jesse/   # the only included project (26.6 s source excerpt)
└── docs/
    ├── GUIDE.md              # this detailed guide
    ├── reference/
    │   └── breaking-bad-walt-vs-mike.project.json   # text-only, no footage
    ├── screenshots/          # editor.png, review.png, pause-preview.png,
    │                         # pause-after-typing.png, pause-settings.png, new-project.png
    └── stills/               # demo stills
```

`scripts/snapshot.js <projectId> <output-time> [output.png]` renders one source+overlay
frame for quick visual checks without a full export. The time is on the output timeline
(after typing freezes, extra pauses and the Game Review hold); a frame inside a freeze
or the review tail shows the held source frame.

---

## Credits

The Studio Demo contains a 26.6 s *Breaking Bad* excerpt taken from the reference video
“Walt Outplays Mike Analysed like Chess | Breaking Bad” by **Analysed Like Chess**
(https://www.youtube.com/@analysedlikechess). *Breaking Bad* footage, characters and
dialogue remain the property of Sony Pictures Television and their respective rights
holders; the reference edit, analysis and original overlays are by Analysed Like Chess.
The short excerpt is included for non-commercial demonstration and commentary with
attribution; no affiliation or endorsement is implied, and attribution does not grant a
license. The full reference video is not in this repository. Roboto (OFL 1.1) and the
Font Awesome thumbs-up glyph (CC BY 4.0) are bundled with their attributions; the
keyboard clicks come from the reference clip. See [CREDITS.md](../CREDITS.md) for the
full attribution and license details. All other code, UI and original vector drawings
were created for this project.
