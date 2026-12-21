/**
 * Mapping from a move classification to the move-created sound taken from
 * the reference analysis video. Standard moves use a neutral chess-piece tick
 * (there is a distinct higher White variant and lower Black variant); Great,
 * Mistake, Inaccuracy and Blunder each have their own effect. Brilliant is the
 * balanced blend of the original Brilliant cue plus the White standard-move tick.
 *
 * Excellent uses the standard move tick. The chess.com CHECKMATE cue (from the
 * Sound Effects - Chess.com Sounds clip) is used for Checkmate; Miss stays silent.
 */
export const MOVE_SOUND_KEYS = [
  'standard-white', 'standard-black', 'great', 'mistake', 'blunder', 'brilliant', 'inaccuracy', 'checkmate',
];

export function moveSoundKeyFor(ev) {
  switch (ev?.classification) {
    case 'great': return 'great';
    case 'brilliant': return 'brilliant';
    case 'mistake': return 'mistake';
    case 'inaccuracy': return 'inaccuracy';
    case 'blunder': return 'blunder';
    case 'checkmate': return 'checkmate';
    case 'book':
    case 'best':
    case 'good':
    case 'excellent':
      return ev.side === 'black' ? 'standard-black' : 'standard-white';
    default:
      return null;
  }
}
