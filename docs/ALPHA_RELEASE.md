# Chess Review Studio v0.1.0-alpha.5 — desktop alpha

The fifth desktop alpha: an Electron wrapper around the local Chess Review Studio
editor. Each installer bundles Electron, Node, ffmpeg and ffprobe — no runtime
dependencies.

## Downloads

| Platform | Asset |
|---|---|
| macOS Apple Silicon (arm64) | `Chess-Review-Studio-0.1.0-alpha.5-mac-arm64.dmg` |
| macOS Intel (x64) | `Chess-Review-Studio-0.1.0-alpha.5-mac-x64.dmg` |
| Windows x64 | `Chess-Review-Studio-0.1.0-alpha.5-win-x64.exe` |
| Linux x64 | `Chess-Review-Studio-0.1.0-alpha.5-linux-x86_64.AppImage` |

Checksums are attached as `SHA256SUMS.txt`.

## What changed since alpha.4

- **Balanced Brilliant sound** — the Brilliant cue now layers the original Brilliant
  sound with the White standard book-move tick at equal K-weighted weight. The combined
  mix is re-normalized to −25.5 LUFS, so it stays level-matched with the other move
  sounds and keeps the project’s move-sound gain.
- Updated the sound and credit notes accordingly.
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
