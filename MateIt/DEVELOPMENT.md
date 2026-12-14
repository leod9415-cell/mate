# MateIt development notes

## Current branch changes (1.5.1)

- Redesigned popup and Analysis Studio launcher.
- Local Stockfish FEN analysis with selectable depth and MultiPV candidate lines.
- FEN position preview rendered as an 8x8 board.
- Candidate principal variations are rendered as individually clickable UCI move tokens; clicking copies a move and marks the selected line/ply.
- The strongest principal variation's second move is surfaced as the engine's predicted reply to the first move.
- PGN import currently extracts headers and SAN tokens for display.
- Chess.com live observer remains informational and does not provide engine advice during competitive human games.

## Still not implemented

- Legal PGN replay from SAN into sequential FEN positions.
- Automatic per-ply engine analysis and move classifications (best, excellent, good, inaccuracy, mistake, blunder).
- Reliable brilliant-move detection. A brilliant label must not be inferred from centipawn loss alone; tactical/sacrifice evidence is required.
- Opening-book recognition.
- Click-through variation replay on a live-updating board. Current variation tokens are clickable for copying, not board replay.
- Automatic opponent response after a selected move on a replayed board.
- Browser runtime verification of Stockfish worker/WASM loading and Chess.com observer selectors.

## Analysis modules

- src/analysis/uci-analysis.js: UCI adapter for the Stockfish Worker with MultiPV.
- src/analysis/move-classifier.js: configurable post-game labels; brilliant requires independent tactical evidence.
- src/analysis/variation-explorer.js: FEN board preview and clickable PV token rendering.

## Performance principles

- Reuse one worker rather than spawning one per ply.
- Cancel stale searches when the selected position changes.
- Cache analysis by FEN and engine settings.
- Use shallow MultiPV for quick previews, then deepen selected positions.
- Keep engine work off the UI thread.

Engine analysis is intended for completed games, analysis positions and practice, not live competitive human games.
