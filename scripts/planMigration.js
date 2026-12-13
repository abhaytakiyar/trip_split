import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { planMigration } from '../src/lib/migrationPlan.js';

const [snapshotFile, reviewFile, outputFile] = process.argv.slice(2);
if (!snapshotFile || !reviewFile || !outputFile || process.argv.length !== 5) {
  console.error('Usage: node scripts\\planMigration.js <backup.json> <review.json> <new-plan.json>');
  process.exitCode = 1;
} else {
  try {
    const snapshotBytes = await readFile(snapshotFile);
    const reviewBytes = await readFile(reviewFile);
    const plan = planMigration(JSON.parse(snapshotBytes), JSON.parse(reviewBytes));
    const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
    await writeFile(outputFile, JSON.stringify({
      format: 1, backupSha256: hash(snapshotBytes), reviewSha256: hash(reviewBytes), ...plan
    }, null, 2), { flag: 'wx' });
    console.log(`Plan created: ${plan.trips.length} trip(s), ${plan.issues.length} needing review. No database changes were made.`);
    if (plan.issues.length) process.exitCode = 2;
  } catch (error) {
    console.error(`Migration planning failed: ${error.message}`);
    process.exitCode = 1;
  }
}
