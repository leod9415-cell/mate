# MateIt development notes

This branch adds a maintainable source layer alongside the existing packaged extension.
The existing built assets are intentionally unchanged.

## Analysis modules

- src/analysis/uci-analysis.js: UCI adapter for the Stockfish Worker. Supports MultiPV.
- src/analysis/move-classifier.js: configurable post-game move labels based on centipawn loss.
  Brilliant labels require separate tactical evidence; centipawn loss alone is insufficient.

## Next integration steps

1. Identify Stockfish worker creation and its UCI message bridge in the bundle.
2. Wire the adapter into a completed-game/PGN review screen.
3. Reconstruct positions from PGN with a chess-rules library.
4. Analyse each position and the played continuation, then classify from the mover's perspective.
5. Add opening-book lookup and a separate tactical detector for brilliant moves.
6. Build a compact move list, evaluation summary and clickable variation viewer.

## Performance principles

- Reuse one worker rather than spawning one per ply.
- Cancel stale searches when the selected position changes.
- Cache analysis by FEN and engine settings.
- Use shallow MultiPV for quick previews, then deepen selected positions.
- Keep engine work off the UI thread.

This development layer is for completed games, analysis positions and practice.
