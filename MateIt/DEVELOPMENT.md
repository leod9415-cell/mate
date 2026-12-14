# MateIt development notes

## Implemented in 1.6.1

- Redesigned popup and Analysis Studio.
- Local Stockfish FEN analysis with depth and MultiPV candidate lines.
- FEN board preview and clickable principal-variation moves that apply the selected UCI move sequence to the board.
- PGN replay backed by chess.js 0.13.4: validates legal SAN, respects PGN setup/FEN headers, reconstructs every position, and provides previous/next move navigation.
- Dedicated local Stockfish worker for completed-game review. Each ply is scored before and after the played move; centipawn loss is calculated from the mover's perspective.
- Per-move labels for best, excellent, good, inaccuracy, mistake and blunder, plus a conservative brilliant candidate heuristic for material sacrifices that preserve evaluation.
- Per-move best alternative and strongest opponent reply are shown.
- Small built-in opening-line recognition list. This is not a comprehensive opening-book database.
- Review depth selection, progress reporting, stop control and an in-memory FEN/depth analysis cache.
- Live Chess.com observer tracks board/move count/side to move, attempts to read visible clocks, and can copy the detected move log. It does not provide engine advice during competitive human games.

## Limitations / test status

- The brilliant label is a heuristic candidate, not a definitive tactical judgement. It needs human review and further tactical evidence.
- Opening recognition only covers a small local list of common lines; unknown openings are not book-labelled.
- Game review performs two sequential Stockfish searches per ply. Caching helps repeated positions, but long games can still take time.
- Variation moves can be applied to the board, but a full branching variation tree with clickable alternate replies is not implemented.
- Clock detection and move-list selectors depend on Chess.com DOM markup and require live browser testing.
- Stockfish worker/WASM runtime still requires browser testing.
- Live competitive human games remain observer-only. Engine recommendations are for completed games, analysis positions and practice.

## Source modules

- src/vendor/chess.js: chess.js 0.13.4 legal move / PGN parser; copyright and license are retained in the source header.
- src/analysis/game-review.js: PGN replay, per-ply scoring, opponent reply, opening prefix and classification.
- src/analysis/move-classifier.js: centipawn-loss labels and conservative brilliant heuristic.
- src/analysis/uci-analysis.js: UCI worker adapter.
- src/analysis/variation-explorer.js: FEN board and PV rendering.
- src/live/live-game-observer.js: informational Chess.com observer.
