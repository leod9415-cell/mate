# MateIt development notes

## Live Chess.com overlay (1.6.2)

The original on-board MateIt panel is the only live interface. It is converted to an observer panel:
- The original Stockfish search loop is disabled for live games.
- The existing panel is retitled **MATEIT · LIVE** and repurposed in place; no second floating panel or separate live window is created.
- The panel detects board orientation from Chess.com's `flipped` class and reports the player's colour automatically.
- It tracks the visible move list, move count, last move, side to move when a board FEN is exposed, and visible clocks when the site exposes them.
- Move-list entries receive compact semantic markers: capture (×), check (+), checkmate (♚), promotion (♕), castling (↔), or ordinary move (•).
- The move list uses Chess.com's board association when available and falls back to its visible move-list component.
- Mutation observers refresh the panel and markers as the game updates.

## Live-play boundary

The live overlay is informational only. It does not calculate or display engine best moves, predicted opponent moves, recommended continuations, or premove advice during human competitive games. Move markers describe the moves that have already happened; they are not move-quality classifications.

## Analysis Studio

The separate Analysis Studio and its PGN review modules remain in the repository from earlier development. They are not part of the live overlay workflow. This update does not add an after-game review feature.

## Validation status

- JavaScript syntax and manifest JSON are checked before committing.
- Browser integration still requires testing on Chess.com because selectors, board orientation classes, move-list markup, and clock markup can change.
- If Chess.com changes its DOM, colour or move detection may show as unavailable until selectors are updated.
- The extension should be reloaded from `chrome://extensions` after downloading the updated branch.
