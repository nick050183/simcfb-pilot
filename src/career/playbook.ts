// SimCFB: the plays a coach can practise (PLAY_FOCUS) are the simulation's own playbook and defensive calls
// (data/plays.json, built by simcfb/tools/build-plays.cjs). This replaces the August engine's play catalog.
import plays from './data/plays.json';

export interface PlayDefinition { readonly id: string; readonly side: 'offense' | 'defense'; readonly name: string; readonly formation: string; readonly kind: string }
const PLAYS = plays as readonly PlayDefinition[];
export function playDefinitions(): readonly PlayDefinition[] { return PLAYS; }
