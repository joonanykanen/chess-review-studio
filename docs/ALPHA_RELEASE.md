# Chess Review Studio v0.1.0-alpha.4 — desktop alpha

The fourth desktop alpha: an Electron wrapper around the local Chess Review Studio
editor. Each installer bundles Electron, Node, ffmpeg and ffprobe — no runtime
dependencies.

## Downloads

| Platform | Asset |
|---|---|
| macOS Apple Silicon (arm64) | `Chess-Review-Studio-0.1.0-alpha.4-mac-arm64.dmg` |
| macOS Intel (x64) | `Chess-Review-Studio-0.1.0-alpha.4-mac-x64.dmg` |
| Windows x64 | `Chess-Review-Studio-0.1.0-alpha.4-win-x64.exe` |
| Linux x64 | `Chess-Review-Studio-0.1.0-alpha.4-linux-x86_64.AppImage` |

Checksums are attached as `SHA256SUMS.txt`.

## What changed since alpha.3

- **Per-move reading pause** — a new Timing field overrides the default pause after
  typing. If it outlasts Duration, the card extends to cover the freeze.
- **Move-made sounds** — the original sounds from the reference analysis, matched in
  K-weighted loudness, plus the chess.com CHECKMATE cue. Book/Good/Best/Excellent use
  the side-specific standard tick; Great, Brilliant, Mistake, Inaccuracy, Blunder and
  Checkmate have individual effects. A sound plays before the keyboard clacks.
- **Checkmate eval** — the evaluation bar fills for the mating side and shows # instead
  of a decimal; the Eval after move field is disabled for Checkmate.
- **Save now** button in the top bar and a best-effort save when the tab closes.
- Rebuilt all desktop installers from the new source.

## Expected OS warnings

These builds are **unsigned and not notarized**. That is deliberate for this alpha,
but it means the operating system cannot verify the publisher.

- **macOS:** Gatekeeper blocks the first launch. Right-click the app in Applications →
  **Open**, then confirm. If it is still blocked, allow it in System Settings →
  Privacy & Security → Open Anyway. As a last resort:
  `xattr -dr com.apple.quarantine "/Applications/Chess Review Studio.app"`.
- **Windows:** SmartScreen may show “Windows protected your PC”. Choose
  **More info → Run anyway**.
- **Linux:** `chmod +x` the AppImage and run it. If FUSE is unavailable, run it with
  `--appimage-extract-and-run`.

## Notes

- Writable projects live in the OS user-data folder (macOS:
  `~/Library/Application Support/Chess Review Studio/projects`), with the included
  Studio Demo seeded there on first launch.
- The app is self-contained and uses a random local port; no network server or account
  is required. Updates are manual (download a newer release); there is no auto-updater.
- The alpha includes the short *Breaking Bad* demo excerpt and GPL/LGPL ffmpeg tools.
  See the repository's CREDITS.md for attribution and licence notes.
- This is early software: back up project folders and expect rough edges. Please report
  bugs at https://github.com/joonanykanen/chess-review-studio/issues.
