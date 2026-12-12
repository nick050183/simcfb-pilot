# SimCFB: known issues (9 Oct, at release)

Things we know about and chose not to change before release, in plain words.

## 1. The 3D film and the official spot can disagree

After the whistle, the 3D viewer lets a tackled runner fall forward up to about 1.5 yards, so his body ends up further
on than where he was really stopped. The simulation itself credits the furthest point the ball reached before the
tackle, and that is the official spot the game uses for the yard line and the first down.

So the picture and the number do not always agree:

- About 0.4% of plays show the runner past the first-down marker in the film while the official spot is short.
- About 3.5% of plays disagree on whether it was a first down at all, one way or the other.

The football result is always the official spot; only the picture is off. A real fix means changing how the tackle and
the pile finish in the viewer's motion code (`motion.js`: `finishContactPlayer` and `finishPilePlayer`), so the body
stops where the official spot is. That is animation work with a risk of new glitches, so it waits until after release.

## 2. Measured before release, for the owner to decide (STEP 0, 9 Oct)

Measured with `tools/play/step0-jobs.ts` and `tools/play/step0-run.cjs`: one full career season (511 games, every
staff planning its weeks) replayed game by game, same teams, same practice, same seeds, on the quick sim ("Sim") and on
the full engine (a game you Watch or Call).

- **Played games do not score more than simmed ones.** Points a team: 34.2 quick, 35.1 full engine. Combined points
  per game have a median of 69 on both. The full engine has a few more 90+ point games (14% against 12%) and a few more
  400-yard passers (9% against 7%), but the gap is small. The high scoring the testers saw is the game's scoring
  everywhere (real college football is closer to 28 points a team), and the owner likes it as it is. Nothing changed.
- **"All in" (commit 69c1664) did not inflate scoring.** In the 128 games where a side went all in, points were the same
  with it as with the older, smaller game-prep weeks (full engine 36.1 against 36.2; quick 34.3 against 33.9). The most
  lopsided plan, at the biggest multiplier a head coach can give (2.88x), moves a game's margin by about 0.5 points on
  the quick sim and 1.9 on the full engine.
- **The new practice rule ("more prep never makes a unit worse") moved scoring a little.** On the same 511 games,
  points a team went 34.2 to 34.8 on the quick sim and 35.1 to 35.2 on the full engine.
- **Interceptions are low across the board, but elite passers are not at zero.** The league throws an interception on
  1.3% of passes (quick sim) and 1.5% (full engine); real college football is about 2.3%. By the quarterback's rating
  the rate is nearly flat: elite passers (90+) 1.2% quick and 1.8% full, the weakest 1.2-1.4%. Over five quick-sim
  seasons, no quarterback with 300 or more attempts had zero interceptions (285 such seasons); 9% had two or fewer.
  Because elite passers are not near zero, nothing was changed. If the owner wants more interceptions overall, that is
  an engine change (the pick chance on a contested throw) and the quick sim's recorded plays (`quick-bank.js`) would
  have to be recorded again; it would cost a little scoring.

## 3. Smaller things the controller may want to look at

- **Recruiting offers now have a ceiling.** The most the user can offer a high-school recruit is next year's room (for
  one already committed, his own offer counts back in), or three times his ask, whichever is more. Anything above that
  is refused with a plain message. Three times the ask keeps a normal offer possible when the room is short, since money
  frees up as players leave.
- **The scheduling step overwrites a stored budget figure.** Once the user picks a non-conference game, the program's
  stored schedule bonus becomes just the picked games' money until the new year recomputes it. The new year's budget is
  computed fresh and is right; only a "next year" estimate shown during scheduling can read low. The Scheduling screen
  itself now shows only the scheduled games' money.
