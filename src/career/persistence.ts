import type { CareerGameArchive, CareerPlayer, CareerSave, Recruit } from './types';
import { CAREER_SAVE_VERSION } from './state';
import { createSeason } from './season';
import { emptyPreparation, initialPracticeCalendar } from './practice';
import { initialDevelopmentOutlook } from './development';
import { deriveSeed, eventRng } from './rng';
import { uniqueName } from './names';
import { ensureCheapCoaches } from './coachMarket';
import type { SourcePlayerRatings } from './data/programTypes';
import { emptySeasonStats } from './gameResults';
export const CAREER_STORAGE_KEY='football-career-save-v1';
const CAREER_DATABASE='football-career-storage-v1';
const CAREER_STORE='saves';
const ARCHIVE_STORE='game-archives';
const COMPACT_FORMAT='career-dictionary-v1';
const COMPRESSED_PREFIX='career-lzw-v2:';
const MAX_LZW_CODE=65_534;
type CompactEnvelope={readonly format:typeof COMPACT_FORMAT;readonly schema:1;readonly keys:readonly string[];readonly data:unknown};
const RATING_KEYS:readonly(keyof SourcePlayerRatings)[]=['SPD','AGI','STR','AWR','ELU','BSC','CTH','RTE','THP','THA','RBK','PBK','TAK','COV','PRS','BSH','PAC','PST','KST','KAC','RTL','DUR'];
function packRatings(ratings:SourcePlayerRatings):readonly number[]{return RATING_KEYS.map(key=>ratings[key])}
function unpackRatings(values:unknown):SourcePlayerRatings{if(!Array.isArray(values)||values.length!==RATING_KEYS.length)throw new Error('Career save has invalid ratings');return Object.fromEntries(RATING_KEYS.map((key,index)=>[key,values[index]])) as unknown as SourcePlayerRatings}

function packDomain(save:CareerSave):unknown{return{...save,
  players:Object.values(save.players).map(player=>[player.id,player.teamId,player.name,player.position,player.class,player.recruitingStars,packRatings(player.ratings),player.weight,player.overall,player.salary,player.marketValue,player.requestedSalary,player.developmentOutlook,player.trainingProgress,player.developmentMomentum,player.trajectoryMarketPremium,player.originalProgramId,player.origin,player.portalStatus,player.depthIndex,player.archetype,player.injury??null]),
  recruits:save.recruits.map(recruit=>[recruit.id,recruit.name,recruit.position,recruit.stars,packRatings(recruit.ratings),recruit.overall,recruit.weight,recruit.archetype,recruit.initialDevelopmentOutlook,recruit.highSchoolId,recruit.homeCity,recruit.homeState,recruit.homeLat,recruit.homeLon,recruit.nativeAffinityByTeam,recruit.personality,recruit.askingSalary,recruit.committedTeamId,recruit.commitmentStrength,recruit.interest,recruit.signingStatus,recruit.signedTeamId,recruit.targetedTeamIds??[],recruit.relationshipByTeam??{}]),
}}

function unpackDomain(value:unknown):unknown{
  if(typeof value!=='object'||value===null)return value;const packed=value as Record<string,unknown>;if(!Array.isArray(packed.players)||!Array.isArray(packed.recruits))return value;
  const players=Object.fromEntries(packed.players.map(raw=>{if(!Array.isArray(raw)||(raw.length!==21&&raw.length!==22))throw new Error('Career save has an invalid player row');const player:CareerPlayer={id:raw[0] as string,teamId:raw[1] as string|null,name:raw[2] as string,position:raw[3] as CareerPlayer['position'],class:raw[4] as CareerPlayer['class'],recruitingStars:raw[5] as number,ratings:unpackRatings(raw[6]),weight:raw[7] as number,overall:raw[8] as number,salary:raw[9] as number,marketValue:raw[10] as number,requestedSalary:raw[11] as number,developmentOutlook:raw[12] as number,trainingProgress:raw[13] as CareerPlayer['trainingProgress'],developmentMomentum:raw[14] as number,trajectoryMarketPremium:raw[15] as number,originalProgramId:raw[16] as string|null,origin:raw[17] as CareerPlayer['origin'],portalStatus:raw[18] as CareerPlayer['portalStatus'],depthIndex:raw[19] as number,archetype:raw[20] as string,injury:(raw[21] as CareerPlayer['injury'])??null};return[player.id,player]}));
  const recruits=packed.recruits.map(raw=>{if(!Array.isArray(raw)||(raw.length!==18&&raw.length!==22&&raw.length!==24))throw new Error('Career save has an invalid recruit row');return{id:raw[0] as string,name:raw[1] as string,position:raw[2] as Recruit['position'],stars:raw[3] as number,ratings:unpackRatings(raw[4]),overall:raw[5] as number,weight:raw[6] as number,archetype:raw[7] as string,initialDevelopmentOutlook:raw[8] as number,highSchoolId:raw[9] as string,homeCity:raw[10] as string,homeState:raw[11] as string,homeLat:raw[12] as number,homeLon:raw[13] as number,nativeAffinityByTeam:raw[14] as Recruit['nativeAffinityByTeam'],personality:raw[15] as Recruit['personality'],askingSalary:raw[16] as number,committedTeamId:raw[17] as string|null,commitmentStrength:(raw[18] as number|undefined)??(raw[17]?100:0),interest:(raw[19] as Recruit['interest']|undefined)??[],signingStatus:(raw[20] as Recruit['signingStatus']|undefined)??'UNSIGNED',signedTeamId:(raw[21] as string|null|undefined)??null,targetedTeamIds:(raw[22] as Recruit['targetedTeamIds']|undefined)??[],relationshipByTeam:(raw[23] as Recruit['relationshipByTeam']|undefined)??{}} satisfies Recruit});
  return{...packed,players,recruits};
}

/**
 * Career has thousands of structurally identical players/recruits. Plain JSON
 * repeats every long property and rating name for every record and can exceed
 * localStorage's common 5 MiB quota. This dictionary representation stores
 * object keys once and uses compact numeric references thereafter. It is only
 * a persistence codec; the live Career domain remains ordinary typed objects.
 */
function dictionaryJson(save:CareerSave):string{
  const keys:string[]=[];const indices=new Map<string,number>();
  const keyIndex=(key:string):number=>{const found=indices.get(key);if(found!==undefined)return found;const index=keys.length;keys.push(key);indices.set(key,index);return index};
  const encode=(value:unknown):unknown=>{
    if(value===null||typeof value==='string'||typeof value==='boolean')return value;
    if(typeof value==='number')return Number.isFinite(value)?value:null;
    if(Array.isArray(value))return value.map(item=>item===undefined?null:encode(item));
    if(typeof value==='object'){const packed:unknown[]=[-1];for(const [key,item] of Object.entries(value)){if(item===undefined)continue;packed.push(keyIndex(key),encode(item));}return packed;}
    return null;
  };
  return JSON.stringify({format:COMPACT_FORMAT,schema:1,keys,data:encode(packDomain(save))} satisfies CompactEnvelope);
}

/** A dependency-free LZW pass keeps the save comfortably below even a crowded
 * localStorage quota. Codes are stored directly as UTF-16 units; unlike base64,
 * this does not expand the compressed bytes by another third. */
function compress(value:string):string{
  const bytes=new TextEncoder().encode(value);if(bytes.length===0)return'';
  const dictionary=new Map<string,number>();let nextCode=256;let word=String.fromCharCode(bytes[0]!);const output:string[]=[];
  const codeFor=(entry:string):number=>entry.length===1?entry.charCodeAt(0):dictionary.get(entry)!;
  for(let index=1;index<bytes.length;index+=1){const symbol=String.fromCharCode(bytes[index]!);const candidate=word+symbol;if(dictionary.has(candidate)){word=candidate;continue;}output.push(String.fromCharCode(codeFor(word)+1));if(nextCode<=MAX_LZW_CODE)dictionary.set(candidate,nextCode++);word=symbol;}
  output.push(String.fromCharCode(codeFor(word)+1));return output.join('');
}

function decompress(value:string):string{
  if(value.length===0)return'';const dictionary:string[]=[];for(let code=0;code<256;code+=1)dictionary[code]=String.fromCharCode(code);let nextCode=256;
  const first=value.charCodeAt(0)-1;if(first<0||first>255)throw new Error('Career save has invalid compressed data');let word=dictionary[first]!;const output:string[]=[word];
  for(let index=1;index<value.length;index+=1){const code=value.charCodeAt(index)-1;let entry=dictionary[code];if(entry===undefined&&code===nextCode)entry=word+word[0];if(entry===undefined)throw new Error('Career save has invalid compressed code');output.push(entry);if(nextCode<=MAX_LZW_CODE)dictionary[nextCode++]=word+entry[0];word=entry;}
  const binary=output.join('');const bytes=new Uint8Array(binary.length);for(let index=0;index<binary.length;index+=1)bytes[index]=binary.charCodeAt(index);return new TextDecoder().decode(bytes);
}

export function serializeCareer(save:CareerSave):string{return COMPRESSED_PREFIX+compress(dictionaryJson(save));}

function decodeCompact(envelope:CompactEnvelope):unknown{
  const decode=(value:unknown):unknown=>{
    if(!Array.isArray(value))return value;
    if(value[0]!==-1)return value.map(decode);
    const result:Record<string,unknown>={};
    for(let index=1;index<value.length;index+=2){const key=envelope.keys[value[index] as number];if(key===undefined)throw new Error('Career save contains an invalid compact key');result[key]=decode(value[index+1]);}
    return result;
  };
  return unpackDomain(decode(envelope.data));
}

export function deserializeCareer(raw:string):unknown{
  const parsed=JSON.parse(raw.startsWith(COMPRESSED_PREFIX)?decompress(raw.slice(COMPRESSED_PREFIX.length)):raw) as unknown;
  if(typeof parsed==='object'&&parsed!==null&&(parsed as Partial<CompactEnvelope>).format===COMPACT_FORMAT){const envelope=parsed as CompactEnvelope;if(envelope.schema!==1||!Array.isArray(envelope.keys))throw new Error('Career save has an invalid compact dictionary');return decodeCompact(envelope);}
  return parsed;
}

export function saveCareer(save:CareerSave,storage:Pick<Storage,'setItem'>=localStorage):void{storage.setItem(CAREER_STORAGE_KEY,serializeCareer(save));}
function openCareerDatabase():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const request=indexedDB.open(CAREER_DATABASE,2);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(CAREER_STORE))request.result.createObjectStore(CAREER_STORE);if(!request.result.objectStoreNames.contains(ARCHIVE_STORE))request.result.createObjectStore(ARCHIVE_STORE)};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error??new Error('Unable to open Career database'));});}
async function writeDatabase(value:string):Promise<void>{const database=await openCareerDatabase();try{await new Promise<void>((resolve,reject)=>{const transaction=database.transaction(CAREER_STORE,'readwrite');transaction.objectStore(CAREER_STORE).put(value,CAREER_STORAGE_KEY);transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error??new Error('Unable to save Career'));transaction.onabort=()=>reject(transaction.error??new Error('Career save was aborted'));});}finally{database.close();}}
async function readDatabase():Promise<string|null>{const database=await openCareerDatabase();try{return await new Promise<string|null>((resolve,reject)=>{const request=database.transaction(CAREER_STORE,'readonly').objectStore(CAREER_STORE).get(CAREER_STORAGE_KEY);request.onsuccess=()=>resolve(typeof request.result==='string'?request.result:null);request.onerror=()=>reject(request.error??new Error('Unable to load Career'));});}finally{database.close();}}
async function deleteDatabaseSave():Promise<void>{const database=await openCareerDatabase();try{await new Promise<void>((resolve,reject)=>{const transaction=database.transaction([CAREER_STORE,ARCHIVE_STORE],'readwrite');transaction.objectStore(CAREER_STORE).delete(CAREER_STORAGE_KEY);transaction.objectStore(ARCHIVE_STORE).clear();transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error??new Error('Unable to delete Career'));});}finally{database.close();}}

/** IndexedDB is authoritative in browsers because its quota is much larger.
 * Compact localStorage remains a synchronous fallback for restricted contexts. */
export async function saveCareerDurable(save:CareerSave):Promise<void>{const serialized=serializeCareer(save);let databaseError:unknown=null;if(typeof indexedDB!=='undefined'){try{await writeDatabase(serialized);}catch(error){databaseError=error;}}try{if(typeof localStorage!=='undefined')localStorage.setItem(CAREER_STORAGE_KEY,serialized);else if(databaseError!==null)throw databaseError;}catch(error){if(typeof indexedDB==='undefined'||databaseError!==null)throw error;}}
type LegacyPlayer=CareerPlayer&{potentialCeiling?:number;developmentTrait?:number};type LegacyRecruit=Recruit&{potentialCeiling?:number;developmentTrait?:number};
export function migrateCareer(raw:unknown):CareerSave|null{const s=migrateCareer0(raw);return s?postseasonPractice(uniqueRosterNames(ensureCheapCoaches(s))):null;}
/** (7 Oct: a save that reached championship week or the playoff before it had practice there carries last week's 'done':
 *  the week's practice opens again unless it was run for this very week) */
function postseasonPractice(save0:CareerSave):CareerSave{/* (and a practice setting lost to the summer reset - it dropped Auto manage - goes back to the staff planning) */const save=save0.practice.autoPlan===undefined?{...save0,practice:{...save0.practice,autoPlan:true}}:save0;return(save.phase==='CONFERENCE_CHAMPIONSHIPS'||save.phase==='PLAYOFF')&&save.practice.resolvedThisWeek&&save.practice.seasonWeekDone!==save.season.week?{...save,practice:{...save.practice,resolvedThisWeek:false}}:save;}
/** (7 Oct: two Rashad Carters at Notre Dame - the old pools had 528 names. On load, the second of a name on a roster gets
 *  another last name; nothing else about him changes.) */
function uniqueRosterNames(save:CareerSave):CareerSave{let players=save.players,changed=false;
  for(const p of Object.values(save.programs)){const taken=new Set<string>();for(const id of p.roster){const pl=players[id];if(!pl)continue;const name=uniqueName(taken,pl.name,eventRng(save.careerSeed,id,'rename'));taken.add(name);if(name!==pl.name){if(!changed){players={...players};changed=true;}players[id]={...pl,name};}}}
  return changed?{...save,players}:save;}
function migrateCareer0(raw:unknown):CareerSave|null{if(typeof raw!=='object'||raw===null)return null;const parsed=raw as CareerSave;if(parsed.version===CAREER_SAVE_VERSION)return parsed;if(parsed.version!==1&&parsed.version!==2&&parsed.version!==3&&parsed.version!==4&&parsed.version!==5)return null;
  const players=Object.fromEntries(Object.entries(parsed.players).map(([id,value])=>{const legacy=value as LegacyPlayer;const {potentialCeiling:_oldCeiling,developmentTrait:_oldTrait,...player}=legacy;return[id,{...player,developmentOutlook:initialDevelopmentOutlook(player.recruitingStars,deriveSeed(parsed.careerSeed,id,'v3-migration')),trainingProgress:{},developmentMomentum:0,trajectoryMarketPremium:1}];})) as CareerSave['players'];
  const recruits=(parsed.recruits??[]).map(value=>{const legacy=value as LegacyRecruit;const {potentialCeiling:_oldCeiling,developmentTrait:_oldTrait,...recruit}=legacy;return{...recruit,initialDevelopmentOutlook:recruit.initialDevelopmentOutlook??initialDevelopmentOutlook(recruit.stars,deriveSeed(parsed.careerSeed,recruit.id,'v3-migration')),commitmentStrength:recruit.commitmentStrength??(recruit.committedTeamId?100:0),interest:recruit.interest??[],signingStatus:recruit.signingStatus??'UNSIGNED',signedTeamId:recruit.signedTeamId??null};});
  const normalizeCoach=(coach:CareerSave['unemployedCoaches'][number],teamId:string|null)=>({...coach,currentTeamId:coach.currentTeamId??teamId,reputation:coach.reputation??Math.round((coach.ratings.motivator+coach.ratings.recruiter+coach.ratings.offenseDeveloper+coach.ratings.defenseDeveloper)/4),almaMaterTeamId:coach.almaMaterTeamId??null,preferredTeamIds:coach.preferredTeamIds??[],homeState:coach.homeState??null,contractStartYear:coach.contractStartYear??(teamId?parsed.year:0),contractEndYear:coach.contractEndYear??(teamId?parsed.year+2:0)});
  const programs=Object.fromEntries(Object.entries(parsed.programs).map(([id,p])=>[id,{...p,staff:Object.fromEntries(Object.entries(p.staff).map(([role,coach])=>[role,coach?normalizeCoach(coach,id):coach])),scheduleRevenueBonus:p.scheduleRevenueBonus??0,preparation:parsed.version>=3?p.preparation:emptyPreparation()}]));
  const practicePhase=parsed.phase==='SPRING'||parsed.phase==='SUMMER'||parsed.phase==='PRESEASON'||parsed.phase==='REGULAR_SEASON'?parsed.phase:'REGULAR_SEASON';
  const practice=parsed.version>=3?{...parsed.practice,activePlan:null,repeatPlan:null}:initialPracticeCalendar(practicePhase);
  const migrated={...parsed,version:CAREER_SAVE_VERSION,players,recruits,programs,unemployedCoaches:(parsed.unemployedCoaches??[]).map(coach=>normalizeCoach(coach,null)),practice,archivedGames:parsed.archivedGames??[],season:parsed.season?{...parsed.season,stats:parsed.season.stats??emptySeasonStats()}:parsed.season} as CareerSave;
  if(parsed.version===1||!parsed.season){const draft={...migrated,phase:'REGULAR_SEASON' as const};return{...draft,season:createSeason(draft)};}return migrated;}
export function loadCareer(storage:Pick<Storage,'getItem'>=localStorage):CareerSave|null{const raw=storage.getItem(CAREER_STORAGE_KEY);if(raw===null)return null;try{return migrateCareer(deserializeCareer(raw));}catch{return null;}}
export function deleteCareer(storage:Pick<Storage,'removeItem'>=localStorage):void{storage.removeItem(CAREER_STORAGE_KEY);}
export async function loadCareerDurable():Promise<CareerSave|null>{if(typeof indexedDB!=='undefined'){try{const raw=await readDatabase();if(raw!==null){const save=migrateCareer(deserializeCareer(raw));if(save!==null)return save;}}catch{/* Fall through to the legacy/local copy. */}}return typeof localStorage==='undefined'?null:loadCareer();}
export async function deleteCareerDurable():Promise<void>{archivedHere.clear();if(typeof localStorage!=='undefined')deleteCareer();if(typeof indexedDB!=='undefined')await deleteDatabaseSave();}
/** WHICH BOX SCORES ARE ON THIS DEVICE (7 Oct, the desk tester: after Load a backup every Box score button ended in "That box
 * score is not on this device" - they stay on the device that played the games; a backup does not carry them): the
 * archive's keys, read once, and every one saved since. Null when they cannot be read (the buttons stay). */
const archivedHere=new Set<string>();let archiveKeys:Promise<ReadonlySet<string>|null>|null=null;
export function careerArchiveIds():Promise<ReadonlySet<string>|null>{return archiveKeys??=(async()=>{if(typeof indexedDB==='undefined')return null;try{const database=await openCareerDatabase();try{const keys=await new Promise<IDBValidKey[]>((resolve,reject)=>{const request=database.transaction(ARCHIVE_STORE,'readonly').objectStore(ARCHIVE_STORE).getAllKeys();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error??new Error('Unable to list Career game archives'));});for(const key of keys)archivedHere.add(String(key));return archivedHere;}finally{database.close();}}catch{archiveKeys=null;return null;}})();}
export async function saveCareerGameArchive(archive:CareerGameArchive):Promise<void>{archivedHere.add(archive.archiveId);if(typeof indexedDB==='undefined')return;const database=await openCareerDatabase();try{await new Promise<void>((resolve,reject)=>{const transaction=database.transaction(ARCHIVE_STORE,'readwrite');transaction.objectStore(ARCHIVE_STORE).put(archive,archive.archiveId);transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error??new Error('Unable to archive Career game'));});}finally{database.close();}}
export async function loadCareerGameArchive(archiveId:string):Promise<CareerGameArchive|null>{if(typeof indexedDB==='undefined')return null;const database=await openCareerDatabase();try{return await new Promise<CareerGameArchive|null>((resolve,reject)=>{const request=database.transaction(ARCHIVE_STORE,'readonly').objectStore(ARCHIVE_STORE).get(archiveId);request.onsuccess=()=>resolve((request.result as CareerGameArchive|undefined)??null);request.onerror=()=>reject(request.error??new Error('Unable to load Career game archive'));});}finally{database.close();}}
