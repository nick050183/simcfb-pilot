// The football runtime: the existing plain-JS simulation, game engine, CPU coaches, playbook drawer and 3D field from
// "design astra/arcade-3d", loaded as native ES modules from /astra/ (vite.config.ts serves or copies them). They
// set globals (BetterOracle, FootballGame, FootballCoach, FOOTBALL_TEAMS); this file loads them in order and gives
// the app typed handles. Nothing here changes how a play is simulated.

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Side = 'home' | 'away';

export interface TeamData {
  id: string; school: string; name: string; nickname: string; abbr: string; conference: string; tier: string;
  colors: { primary: string; secondary: string; accent?: string };
  ovr: number; ratings: Record<'qb' | 'rb' | 'wr' | 'ol' | 'dl' | 'lb' | 'db', number>;
  kicker: { name: string; power: number; accuracy: number }; punter: { name: string; power: number; accuracy: number };
  players: Record<string, [string, number][]>;
}
export interface LogEntry {
  n: number; q: number; clock: number; team: Side | null; text: string; kind: string; score: Record<Side, number>;
  ctx: { pos: Side; down: number; togo: number; ballOn: number; m: number };
  before?: { q: number; clock: number; down?: number; togo?: number; ballOn?: number; desc: string; spot: string };
  film?: any; call?: string; playKind?: string; yards?: number; why?: any; sheet?: string; fg?: number; chance?: number;
}
export interface GameState {
  seed: number; teams: Record<Side, TeamData>; quarter: number; clock: number; quarterLen: number;
  score: Record<Side, number>; timeouts: Record<Side, number>; possession: Side; ballOn: number; down: number; togo: number;
  phase: string; final: boolean; ot: any; user: Side | null; log: LogEntry[]; clockRunning: boolean;
  drive: any; stats: Record<Side, any>; players: Record<Side, Record<string, any>>; quarterScores: Record<Side, number[]>; drives: any[];
}
export type Need =
  | { type: 'final' } | { type: 'auto' } | { type: 'offense' } | { type: 'kickoff' } | { type: 'kickreturn' }
  | { type: 'pat'; forced: boolean } | { type: 'stdef'; kind: 'punt' | 'fg' }
  | { type: 'defense'; form: string; formName: string; play: string };
export interface Game { state: GameState; need(): Need; step(input?: any): boolean; timeout(): boolean; runOut(): boolean }
export interface BookPlay {
  id: string; number: string; name: string; formation: string; kind: 'run' | 'pass'; scheme: string; description: string;
}
export interface Football {
  B: any; Engine: any; Coach: any; teams: TeamData[];
  film: { oracleData(seed: number, o: any): Promise<any>; oracleKickData(seed: number, k: any): Promise<any>; oracleBook(): BookPlay[]; oracleDefenseLook(play: string, def: string, how?: any): Promise<any> };
  playbook: { drawPlay(p: BookPlay, flip: boolean): SVGElement; drawDefense(look: any): SVGElement };
}

const BASE = import.meta.env.BASE_URL + 'astra/arcade-3d/';
// (a plain native import: Vite's dev server would add ?import to an import() it can see, and the same file reached
// from inside the football code without it would then load twice, as two separate modules)
const nativeImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
const load = (p: string) => nativeImport(new URL(BASE + p, location.href).href);
const G = globalThis as any;

let ready: Promise<Football> | null = null;
/** Loads the simulation, the engine, the coaches and every defensive call's recorded tracks. */
export function loadFootball(progress?: (f: number, what: string) => void): Promise<Football> {
  if (ready) return ready;
  ready = (async () => {
    progress?.(0.02, 'Loading the simulation');
    const film = await load('oracle-film.js');           // (the dials, the plays, the coverage tracks, the sim)
    await load('game/teams-data.js'); await load('game/coach.js'); await load('game/engine.js');
    const playbook = await load('playbook.js');
    const defs: { id: string }[] = G.ORACLE_DEF_PLAYS || [];
    let done = 0;
    progress?.(0.1, 'Loading the defences');
    await Promise.all(defs.map((d) => film.oracleLoadDefense(d.id).then(() => { done++; progress?.(0.1 + 0.6 * done / defs.length, 'Loading the defences'); })));
    return { B: G.BetterOracle, Engine: G.FootballGame, Coach: G.FootballCoach, teams: G.FOOTBALL_TEAMS as TeamData[], film, playbook };
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

export interface Field {
  playFilm(data: any, o?: { rate?: number }): void;
  frame(dt: number): any;
  camera: { name: string; next(): string };
  on: (kind: string, info?: any) => void;
  snap: any; film: any;
  /** The end zones in team colours: ahead = the one the team with the ball is going for, behind = the one it comes from. */
  setEndZones?(z: { ahead: EndZone | null; behind: EndZone | null } | null): void;
  /** Lets the field go: its pictures, its renderer and its WebGL context (live-field.js / world.js dispose). */
  dispose(): void;
  /** The WebGL context is lost: nothing more is drawn on this field (a new one has to be built on a new canvas). */
  readonly lost: boolean;
}
export interface EndZone { name: string; primary: string; secondary: string }
/** The 3D field (live-field.js) on a canvas. mobile = the lighter athlete model and a 30 fps cap. */
export async function createField(canvas: HTMLCanvasElement, mobile: boolean): Promise<Field> {
  const m = await load('live-field.js');
  return m.createField(canvas, { mobile, frameMs: mobile ? 1000 / 30 : null });
}

export interface Kit { primary: string; secondary: string; home: boolean; mark: string }
/** Dresses the two sides of the next film in their teams' colours (kit.js setTeamKits). */
export async function setKits(offense: Kit, defense: Kit) {
  const m = await load('kit.js');
  m.setTeamKits({ offense, defense });
}
