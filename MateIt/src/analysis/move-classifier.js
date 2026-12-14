/**
 * Post-game move labels based on engine centipawn loss.
 * Scores must be normalised to the mover's point of view.
 * Brilliant requires separate tactical/sacrifice evidence; centipawn loss
 * alone is not sufficient to identify a brilliant move.
 */
export const DEFAULT_THRESHOLDS = Object.freeze({
  best: 10, excellent: 25, good: 50, inaccuracy: 100, mistake: 200,
});

export function classifyMove({
  centipawnLoss, isBookMove = false, isForced = false,
  brilliantEvidence = false, thresholds = DEFAULT_THRESHOLDS,
} = {}) {
  if (isBookMove) return { label: "book", symbol: "📖", title: "Book move" };
  const loss = Number(centipawnLoss);
  if (!Number.isFinite(loss)) return { label: "unrated", symbol: "·", title: "Not analysed" };
  if (brilliantEvidence && loss <= thresholds.excellent) return { label: "brilliant", symbol: "!!", title: "Brilliant move" };
  if (isForced && loss <= thresholds.best) return { label: "best", symbol: "★", title: "Only strong move" };
  if (loss <= thresholds.best) return { label: "best", symbol: "★", title: "Best move" };
  if (loss <= thresholds.excellent) return { label: "excellent", symbol: "!", title: "Excellent move" };
  if (loss <= thresholds.good) return { label: "good", symbol: "✓", title: "Good move" };
  if (loss <= thresholds.inaccuracy) return { label: "inaccuracy", symbol: "?!", title: "Inaccuracy" };
  if (loss <= thresholds.mistake) return { label: "mistake", symbol: "?", title: "Mistake" };
  return { label: "blunder", symbol: "??", title: "Blunder" };
}

/** Scores are positive when White is better; mover is "w" or "b". */
export function lossFromMoverPerspective(bestScoreForWhite, playedScoreForWhite, mover) {
  const sign = mover === "w" ? 1 : -1;
  return Math.max(0, (bestScoreForWhite - playedScoreForWhite) * sign);
}
