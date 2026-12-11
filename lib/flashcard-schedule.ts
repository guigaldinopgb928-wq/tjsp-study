export type FlashcardRating = "again" | "hard" | "good" | "easy";
export function nextFlashcardReview(rating: FlashcardRating, previousInterval: number, repetitions: number, now = new Date()) {
  const interval = Math.max(0, previousInterval);
  const days = rating === "again" ? 0 : rating === "hard" ? Math.max(1, Math.ceil(interval * 1.2)) : rating === "good" ? (repetitions === 0 ? 1 : Math.max(1, Math.ceil(interval * 2))) : (repetitions === 0 ? 4 : Math.max(4, Math.ceil(interval * 3)));
  const intervalDays = Math.min(365, days);
  return { intervalDays, nextReviewAt: new Date(now.getTime() + (intervalDays ? intervalDays * 86400000 : 600000)), repetitions: repetitions + 1, grade: ["again", "hard", "good", "easy"].indexOf(rating) };
}
