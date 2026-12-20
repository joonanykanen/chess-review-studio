/**
 * Move classifications. Colours and wording follow the familiar
 * chess-review visual language (Brilliant … Blunder).
 */
export const CLASSIFICATIONS = {
  brilliant: {
    label: 'Brilliant',
    color: '#0898a0',
    titleColor: '#22b3bd',
    symbol: '!!',
    phrase: 'is brilliant',
    icon: 'brilliant',
  },
  great: {
    label: 'Great',
    color: '#5080a8',
    titleColor: '#6aa0ce',
    symbol: '!',
    phrase: 'is a great move',
    icon: 'great',
  },
  best: {
    label: 'Best',
    color: '#90a840',
    titleColor: '#a8c85c',
    symbol: '',
    phrase: 'is best',
    icon: 'best',
  },
  excellent: {
    label: 'Excellent',
    color: '#8fb04a',
    titleColor: '#a8c85c',
    symbol: '',
    phrase: 'is an excellent move',
    icon: 'excellent',
  },
  good: {
    label: 'Good',
    color: '#90a080',
    titleColor: '#a9c19b',
    symbol: '',
    phrase: 'is good',
    icon: 'good',
  },
  book: {
    label: 'Book',
    color: '#a88860',
    titleColor: '#c2a380',
    symbol: '',
    phrase: 'is a book move',
    icon: 'book',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    color: '#f8b838',
    titleColor: '#f8cc62',
    symbol: '?!',
    phrase: 'is an inaccuracy',
    icon: 'inaccuracy',
  },
  mistake: {
    label: 'Mistake',
    color: '#e88820',
    titleColor: '#f39c3c',
    symbol: '?',
    phrase: 'is a mistake',
    icon: 'mistake',
  },
  miss: {
    label: 'Miss',
    color: '#d64a3d',
    titleColor: '#e16658',
    symbol: '×',
    phrase: 'is a miss',
    icon: 'miss',
  },
  blunder: {
    label: 'Blunder',
    color: '#d04028',
    titleColor: '#dd5340',
    symbol: '??',
    phrase: 'is a blunder',
    icon: 'blunder',
  },
  checkmate: {
    label: 'Checkmate',
    color: '#7459d8',
    titleColor: '#b19cff',
    symbol: '#',
    phrase: 'is checkmate',
    icon: 'checkmate',
  },
};

/** Order used in the game-review card and in the editor's picker. */
export const CLASSIFICATION_ORDER = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/** Post-game finish badges. Not quality classifications and not counted in the Game Review. */
export const FINISH_CLASSIFICATIONS = ['checkmate'];

export const SIDES = ['white', 'black'];

export function classificationOf(key) {
  return CLASSIFICATIONS[key] || CLASSIFICATIONS.good;
}

/** "Downstairs" + best -> "Downstairs is best" */
export function autoTitle(notation, key) {
  const meta = classificationOf(key);
  const base = (notation || 'Move').trim() || 'Move';
  return `${base} ${meta.phrase}`;
}

export function sideName(project, side) {
  return project?.players?.[side]?.name || (side === 'white' ? 'White' : 'Black');
}

/**
 * Subtitle line shown under a move title, e.g. "2... Mike · Allows The Call??".
 * The move symbol (?, !!, ?! …) is appended automatically unless disabled.
 */
export function subtitleFor(project, event) {
  const meta = classificationOf(event.classification);
  const actor = (event.actor || '').trim() || sideName(project, event.side);
  const notation = (event.notation || '').trim();
  const symbol = event.appendSymbol === false ? '' : meta.symbol;
  return `${(event.moveNo || '').trim()} ${actor} · ${notation}${symbol}`.replace(/\s+/g, ' ').trim();
}
