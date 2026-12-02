// Chassis unlocks across runs. Progress is a plain record (stored by ui/meta.js):
//   { kills, bestWave, guardians, mostMutations, unlocked: [ids] }
// A run reports its stats as it goes; evaluate() returns the chassis that just became available.
export const STARTERS = ['scout', 'gunner'];
export const UNLOCKS = {
  bulwark: { desc: 'Reach wave 5', test: g => g.bestWave >= 5 },
  skimmer: { desc: 'Reach wave 8', test: g => g.bestWave >= 8 },
  sparker: { desc: 'Pop a sector guardian', test: g => g.guardians >= 1 },
  tinker: { desc: 'Pop 300 enemies across runs', test: g => g.kills >= 300 },
  alchemist: { desc: 'Reach wave 13', test: g => g.bestWave >= 13 },
  gambler: { desc: 'Hold 3 mutations in one run', test: g => g.mostMutations >= 3 }
};

export function newProgress() { return { kills: 0, bestWave: 0, guardians: 0, mostMutations: 0, unlocked: STARTERS.slice() }; }
export function isUnlocked(prog, id, all) { return !!all || STARTERS.indexOf(id) >= 0 || prog.unlocked.indexOf(id) >= 0; }

// Fold a run's numbers (so far) into the progress; returns newly unlocked chassis ids.
// run: { kills, wave, guardians, mutations } for the current run; base: progress at the start of that run.
export function evaluate(prog, base, run) {
  prog.kills = base.kills + run.kills;
  prog.bestWave = Math.max(base.bestWave, run.wave);
  prog.guardians = base.guardians + run.guardians;
  prog.mostMutations = Math.max(base.mostMutations, run.mutations);
  const fresh = [];
  for (const id in UNLOCKS) {
    if (prog.unlocked.indexOf(id) < 0 && UNLOCKS[id].test(prog)) { prog.unlocked.push(id); fresh.push(id); }
  }
  return fresh;
}
