# Credits & licenses

## Bundled assets

- **Roboto fonts** (`assets/fonts/Roboto-*.ttf`) — © The Roboto Project Authors
  (https://github.com/googlefonts/roboto-classic), licensed under the SIL Open Font License 1.1.
  The four static weight files were generated from the official variable font with
  fontTools so the browser preview and the Skia renderer use identical faces.
  License text: `assets/fonts/Roboto-LICENSE.txt`. Source: https://fonts.google.com/specimen/Roboto
- **Keyboard key clicks** (`assets/keyboard/clack-*.wav`) — ten isolated single-key
  sounds extracted from quiet typing moments of the reference video
  “Walt Outplays Mike Analysed like Chess | Breaking Bad”
  (https://www.youtube.com/watch?v=Ef3MhXWWaWA), by **Analysed Like Chess**
  (https://www.youtube.com/@analysedlikechess).
  Each click was cut, high-passed, faded, and peak-normalised. The reference clip and
  its sound effects remain the property of their respective rights holders; the clicks
  are included under the same attribution and non-commercial demo terms as the footage,
  and are not separately licensed.
- **Move-made sounds** (`assets/moves/*.wav`) — the per-class sounds heard at the start
  of cards in the **Analysed Like Chess** reference video
  (https://www.youtube.com/watch?v=Ef3MhXWWaWA): the neutral White/Black piece tick
  for Book/Good/Best/Excellent, plus separate sounds for Great, Mistake, Inaccuracy and
  Blunder. Brilliant is a balanced layer of the original Brilliant cue plus the White
  standard-move tick. They were cut from the reference audio, resampled to 48 kHz mono
  and K-weighted loudness-matched. The reference clip and its sound effects remain the
  property of their respective rights holders and are included under the same
  attribution and non-commercial demo terms as the footage; they are not separately
  licensed.
- **Chess.com checkmate sound** (`assets/moves/checkmate.wav`) — the CHECKMATE effect
  from **“Sound Effects - Chess.com Sounds”** by **𝗙𝗨𝗡𝗡𝗘𝗥**
  (https://www.youtube.com/watch?v=uDvvwfHY8dk). It is the second-last sound in that
  clip (cut after CHECK, before GAME OVER), trimmed, resampled to 48 kHz mono and
  level-matched. The sound and chess.com brand remain the property of their respective
  rights holders; it is included for the non-commercial demo with attribution, not
  under a separate license.
- **Thumbs-up icon** used for the "Excellent" classification — Font Awesome Free 6.7.2
  solid `thumbs-up` icon, © Fonticons, Inc., icons licensed CC BY 4.0
  (https://fontawesome.com/license/free). The path is embedded in `shared/draw.js`;
  only that one glyph is used.

The matching icons for the other classifications (star, exclamation marks, question
marks, check, book, cross, gift) are original vector drawings in `shared/draw.js`.

## Demo footage and reference material

The only included footage is
`projects/studio-demo-walt-vs-jesse/media/source.mp4`: a **26.6-second excerpt** of
*Breaking Bad*, taken from the reference video **“Walt Outplays Mike Analysed like Chess
| Breaking Bad”** by **Analysed Like Chess** (channel:
https://www.youtube.com/@analysedlikechess · video:
https://www.youtube.com/watch?v=Ef3MhXWWaWA).

- *Breaking Bad* — its footage, characters, dialogue, captions, images and marks — is
  the property of **Sony Pictures Television** and its affiliates / respective rights
  holders. All rights reserved.
- The reference video's edit, analysis and original overlays are the work of
  **Analysed Like Chess**.
- The short excerpt is included for a non-commercial demonstration and commentary with
  credit to the creator and rightsholders. There is no affiliation or endorsement, and
  attribution does not grant a license. Replace the excerpt and avatar crops with
  material you are allowed to use before redistributing a build. Rights-holder requests
  to remove the excerpt or derived click samples will be honoured.

The excerpt carries the original video's burnt-in score HUD (covered here by the
studio's HUD name plates) and its original dialogue captions. Its source audio was
levelled up (+14 dB) for this demo. The chess annotations, evaluation bar, card timing,
Game Review card and edited soundtrack are newly produced by this studio. The source
clip, all its footage and the original reference edit remain the property of their
rights holders.

**No full reference video is included in this repository.** The previously bundled
`breaking-bad-walt-vs-mike` project's footage, source audio and avatar crops were
removed. A **text-only** record of its 13-move card data is retained for study and
tests at `docs/reference/breaking-bad-walt-vs-mike.project.json`; it contains no video
or image data. That card data transcribes the reference video's analysis and is
credited to Analysed Like Chess above.

The studio's own code, UI and original icon drawings were created for this project.

## Desktop alpha build notices

The unsigned alpha desktop builds bundle their own runtime rather than requiring
Node.js or ffmpeg on the machine. Those components are distributed under their own
licenses and are not covered by the studio's source:

- **Electron** (MIT), including Chromium/Node runtime notices. Electron-builder places
  `LICENSE.electron.txt` and `LICENSES.chromium.html` in the app resources.
- **ffmpeg** via `ffmpeg-static` 5.3.0 (GPL-3.0-or-later) and **ffprobe** via
  `@ffprobe-installer/ffprobe` 2.1.2 (LGPL-2.1; its platform binary packages declare
  GPL-3.0). Their license files are included with the bundled packages. If you
  redistribute a desktop build, check the GPL/LGPL source-availability and notice
  obligations for these binaries in addition to the footage notice above.
- Desktop installers also contain the bundled Roboto fonts, Font Awesome glyph,
  keyboard WAVs and the short Breaking Bad demo excerpt described above.
