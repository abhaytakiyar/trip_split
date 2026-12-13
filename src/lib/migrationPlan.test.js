import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planMigration } from './migrationPlan.js';

const expense = { type: 'expense', amount: 1, paidBy: 'a', splitType: 'exact', splits: { a: 0.6, b: 0.4 } };
const trip = { id: 'trip', data: { members: [{ id: 'a', uid: 'owner' }, { id: 'b', uid: null }], memberUids: ['owner'] }, expenses: [{ id: 'e1', data: expense }] };
const review = { verifiedOwners: { trip: { uid: 'owner', evidence: 'Reviewed backup' } } };

test('plans only explicitly reviewed owners and preserves document IDs', () => {
  const plan = planMigration({ trips: [trip] }, review);
  assert.equal(plan.issues.length, 0);
  assert.equal(plan.trips[0].ownership.ownerId, 'owner');
  assert.equal(plan.trips[0].expenses[0].id, 'e1');
  assert.equal(plan.trips[0].expenses[0].fields.amountCents, 100);
  assert.deepEqual(expense.splits, { a: 0.6, b: 0.4 });
});

test('blocks unreviewed owners, oversized trips and invalid financial records', () => {
  assert.equal(planMigration({ trips: [trip] }, { verifiedOwners: {} }).trips.length, 0);
  const bad = { ...trip, expenses: [{ id: 'e1', data: { ...expense, splits: { a: 0.6, b: 0.39 } } }] };
  assert.match(planMigration({ trips: [bad] }, review).issues[0].reason, /splits/i);
  const unknown = { ...trip, expenses: [{ id: 'e1', data: { ...expense, splits: { a: 0.6, x: 0.4 } } }] };
  assert.match(planMigration({ trips: [unknown] }, review).issues[0].reason, /unknown member/i);
  const oversized = { ...trip, data: { ...trip.data, members: Array.from({ length: 11 }, (_, i) => ({ id: `${i}` })) } };
  assert.match(planMigration({ trips: [oversized] }, review).issues[0].reason, /ten/);
});

test('excludes every copy of a duplicated trip ID from the migration plan', () => {
  const result = planMigration({ trips: [trip, { ...trip }] }, review);
  assert.equal(result.trips.length, 0);
  assert.equal(result.issues.length, 2);
  assert.ok(result.issues.every((issue) => /duplicate trip ID/i.test(issue.reason)));
});

test('planner writes a new hashed plan without modifying or overwriting its input', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tripsplit-migration-test-'));
  const backupPath = join(dir, 'backup.json');
  const reviewPath = join(dir, 'review.json');
  const planPath = join(dir, 'plan.json');
  try {
    const backup = JSON.stringify({ trips: [trip] });
    writeFileSync(backupPath, backup);
    writeFileSync(reviewPath, JSON.stringify(review));
    execFileSync(process.execPath, [join('scripts', 'planMigration.js'), backupPath, reviewPath, planPath]);
    const plan = JSON.parse(readFileSync(planPath, 'utf8'));
    assert.match(plan.backupSha256, /^[a-f0-9]{64}$/);
    assert.equal(plan.trips[0].id, trip.id);
    assert.equal(readFileSync(backupPath, 'utf8'), backup);
    const second = spawnSync(process.execPath, [join('scripts', 'planMigration.js'), backupPath, reviewPath, planPath]);
    assert.equal(second.status, 1);
  } finally {
    rmSync(backupPath, { force: true });
    rmSync(reviewPath, { force: true });
    rmSync(planPath, { force: true });
    rmdirSync(dir);
  }
});
