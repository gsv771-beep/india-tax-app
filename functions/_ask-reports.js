/**
 * "Not right?" reports from Ask, the chat retired in December 2026. No new ones arrive; the ones sent before
 * are kept for 90 days from when they were sent, as the privacy policy promised, and then deleted. The owner
 * can still read them on /api/feedback-admin until then. Run on each visit (functions/api/counter.js).
 */
export const KEEP_DAYS = 90;

/** Deletes reports older than KEEP_DAYS. A missing table is not an error: nothing was kept. */
export async function pruneAskReports(db, now = Date.now()) {
  try { await db.prepare('DELETE FROM ask_feedback WHERE ts < ?').bind(new Date(now - KEEP_DAYS * 86400000).toISOString()).run(); } catch { /* no table */ }
}
