import assert from 'node:assert/strict';
import { createCareer, playUserGame, finishTheWeek, recordOf, budget, LEDGER, userGameThisWeek } from './api';
let s = createCareer('florida', 777);
while (!userGameThisWeek(s)) { console.log('bye week', s.season.week); s = await finishTheWeek(s); }
let t = Date.now();
const g = userGameThisWeek(s); console.log('week', s.season.week, g?.homeTeamId, 'v', g?.awayTeamId);
const r = playUserGame(s, null, 20261114);
assert.ok(Number.isFinite(r.box.score.home) && Number.isFinite(r.box.score.away));
assert.notEqual(r.box.score.home, r.box.score.away, 'a completed football game has a winner');
assert.ok(r.log.length > 0, 'the full engine produced a play-by-play log');
const repeat = playUserGame(s, null, 20261114);
assert.deepEqual(repeat.box, r.box, 'the same saved career and game seed reproduce the game');
console.log('full game and deterministic replay ms', Date.now() - t, r.box.score, 'won', r.won);
const previousWeek = s.season.week;
t = Date.now(); s = await finishTheWeek(r.save);
assert.ok(s.season.week > previousWeek, 'finishing the week advances the career');
assert.ok(LEDGER.length > 0, 'the other teams played their games');
console.log('rest of week ms', Date.now() - t, 'week now', s.season.week, recordOf(s), budget(s), LEDGER.length);
