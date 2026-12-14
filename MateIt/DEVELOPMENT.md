# MateIt development notes

## Implemented in 1.6.0

- Redesigned popup and Analysis Studio.
- Local Stockfish FEN analysis with depth and MultiPV candidate lines.
- FEN board preview and clickable principal-variation moves that apply the selected UCI move sequence to the board.
- PGN replay backed by chess.js 0.13.4: validates legal SAN, respects PGN setup/FEN headers, reconstructs every position, and provides previous/next move navigation.
- Dedicated local Stockfish worker for completed-game review. Each ply is scored at the position before the played move and after it; centipawn loss is calculated from the mover's perspective.
- Per-move labels for best, excellent, good, inaccuracy, mistake and blunder, plus a conservative brilliant candidate heuristic when a material sacrifice preserves the evaluation.
- Per-move best alternative and strongest opponent reply are shown.
- Small built-in opening-line recognition for common opening sequences. This is not a comprehensive or maintained opening-book database.
- Informational Chess.com live observer; no engine advice during competitive human games.

## Important limitations

- The brilliant label is a heuristic candidate, not a definitive tactical judgement. It needs human review and further tactical evidence.
- Opening recognition only covers a small local list of common lines; unknown openings are not book-labelled.
- Per-ply review currently runs two sequential Stockfish searches at depth 10 per move. Long games may take time; cancellation, caching and adaptive depth are future performance work.
- Variation moves can be applied to the board, but a full branching variation tree with clickable alternate replies is not yet implemented.
- The engine worker/WASM and live Chess.com DOM selectors still require browser runtime testing.
- Live competitive human games remain observer-only. Engine recommendations are for completed games, analysis positions and practice.

## Source modules

- src/vendor/chess.js: chess.js 0.13.4 legal move / PGN parser; copyright and license are retained in the source header.
- src/analysis/game-review.js: PGN replay, per-ply scoring, opponent reply and classification.
- src/analysis/move-classifier.js: centipawn-loss labels and conservative brilliant heuristic.
- src/analysis/uci-analysis.js: UCI worker adapter.
- src/analysis/variation-explorer.js: FEN board and PV rendering.
