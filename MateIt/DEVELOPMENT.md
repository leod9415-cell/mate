# MateIt development notes

## Current branch changes (1.5.0)

- The extension popup is redesigned and opens the Analysis Studio.
- The Analysis Studio starts the bundled local Stockfish worker through the UCI adapter.
- Position analysis supports FEN input, selectable search depth and MultiPV (1, 3 or 5) candidate lines.
- Candidate lines show evaluation/depth and can be copied.
- PGN import displays a parsed SAN move list and player names; move tokens can be copied.
- The Chess.com live observer remains a separate informational panel and does not provide engine advice in competitive human games.

## Important limitations

- PGN import currently parses and displays the move text; it does not replay SAN into legal board positions or automatically evaluate every ply.
- Automatic brilliant-move detection, per-move classification, opening-book recognition and click-to-replay board variations are not yet integrated.
- Candidate continuations are currently shown in UCI coordinate notation, not a graphical board.
- Test the Stockfish worker in the target browser before treating this branch as a release.

## Analysis modules

- src/analysis/uci-analysis.js: UCI adapter for the Stockfish Worker. Supports MultiPV.
- src/analysis/move-classifier.js: configurable post-game move labels based on centipawn loss.
  Brilliant labels require separate tactical evidence; centipawn loss alone is insufficient.

## Performance principles

- Reuse one worker rather than spawning one per ply.
- Cancel stale searches when the selected position changes.
- Cache analysis by FEN and engine settings.
- Use shallow MultiPV for quick previews, then deepen selected positions.
- Keep engine work off the UI thread.

Engine analysis is intended for completed games, analysis positions and practice, not live competitive human games.
