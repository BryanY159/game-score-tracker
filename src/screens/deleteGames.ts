import { showToast } from '../components/Toast';
import { deleteMatches, restoreMatches } from '../db/repos/matches';
import { db } from '../db/schema';

/** Delete games from History (2027-01-02), then offer Undo for about 5 s. */
export async function deleteGames(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await deleteMatches(db, ids);
  showToast(`Deleted ${ids.length} ${ids.length === 1 ? 'game' : 'games'}`, { label: 'Undo', run: () => void restoreMatches(db, ids) });
}
