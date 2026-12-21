# Move-made sounds

Extracted from the reference analysis by Analysed Like Chess:
https://www.youtube.com/watch?v=Ef3MhXWWaWA

| file | source time (s) | classification(s) |
|---|---:|---|
| standard-white.wav | 6.875–6.966 | Book / Good / Best / Excellent, White |
| standard-black.wav | 20.976–21.170 | Book / Good / Best / Excellent, Black |
| great.wav | 96.883–97.245 | Great |
| mistake.wav | 61.166–61.681 | Mistake |
| blunder.wav | 148.696–149.155 | Blunder |
| brilliant.wav | 196.948–197.490 + 6.875–6.966 (layered) | Brilliant (balanced: original Brilliant + white tick) |
| inaccuracy.wav | 241.934–242.113 | Inaccuracy |
| checkmate.wav | 9.629–9.995 (chess.com clip) | Checkmate |

Brilliant is the selected **balanced** layer: the original Brilliant cue plus the White
standard-move tick at equal K-weighted weight, with the combined mix re-normalized to
the same −25.5 LUFS target. The reference analysis has no separate sound for Miss, so
Miss stays silent.
The Checkmate cue comes from the chess.com sounds clip linked in CREDITS.md
(the CHECKMATE sound, the second-last effect in that clip).
All files are 48 kHz mono PCM.

See the repository CREDITS for attribution and usage notes.

## Level mastering

All eight files are level-matched to **−25.5 LUFS K-weighted** (ITU-R BS.1770
K-weighting, ungated over the clipped sample) so that one classification does not
sound louder than another. Peak levels remain below −0.2 dBFS in the files; the
project's Move sound level (default 70%) is applied on top.

Measured before mastering (K-weighted): standard-white −35.1, standard-black −42.3,
great −20.4, brilliant −21.1, mistake −19.7, blunder −18.8, inaccuracy −37.4 LUFS.
The chess.com checkmate cue was −18.9 LUFS before mastering.
