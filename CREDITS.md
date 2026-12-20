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
