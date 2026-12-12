// Loads the game's copy of the simulation (and its plays and defensive calls) into node, exactly as the browser does.
const path = require('path'), fs = require('fs');
const DIR = path.resolve(__dirname, '..');
function load() {
  if (globalThis.BetterOracle && globalThis.FootballGame) return globalThis;
  for (const f of ['oracle-runplays.js', 'oracle-passplays.js', 'oracle-covtracks.js', 'oracle-tracks/index.js']) require(path.join(DIR, f));
  for (const f of fs.readdirSync(path.join(DIR, 'oracle-tracks'))) if (f !== 'index.js' && f.endsWith('.js')) require(path.join(DIR, 'oracle-tracks', f));
  require(path.join(DIR, 'oracle-sim.js'));
  require('./teams-data.js'); require('./coach.js'); require('./engine.js');
  return globalThis;
}
module.exports = { load };
