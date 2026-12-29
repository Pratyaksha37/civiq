import type { CivicService } from './service.js';

// Claim rows before deleting bytes. Issue creation can only attach READY media;
// MongoDB transaction conflicts protect it from racing this state change.
export async function cleanupMedia(
  civic: CivicService,
  apply = false,
  now = new Date(),
) {
  const cutoff = new Date(now.getTime() - 24 * 3600_000);
  const filter = {
    updatedAt: { $lt: cutoff },
    $or: [
      { status: { $in: ['PENDING', 'PROCESSING', 'REJECTED', 'DELETING'] } },
      { status: 'READY', issueId: null },
    ],
  };
  const candidates = await civic.models.Media.find(filter).limit(500);
  let removed = 0;
  for (const candidate of candidates) {
    if (!apply) continue;
    const claimed = await civic.models.Media.findOneAndUpdate(
      { _id: candidate._id, ...filter },
      { $set: { status: 'DELETING' } },
      { returnDocument: 'after' },
    );
    if (!claimed) continue;
    await civic.storage.delete(claimed.rawKey);
    if (claimed.readyKey) await civic.storage.delete(claimed.readyKey);
    await civic.models.Media.deleteOne({
      _id: claimed._id,
      status: 'DELETING',
    });
    removed++;
  }
  return { candidates: candidates.length, removed, limit: 500, dryRun: !apply };
}
