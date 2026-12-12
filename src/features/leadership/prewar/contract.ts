// Shared verbatim with the frontend. Public types and deterministic definitions only.
const STRENGTH_LEGEND='SCATHE Stronger or Opponent Stronger means at least 20% higher estimated battle stats (1.20×); otherwise Similar Estimated Strength. Battle stats are estimates, not guaranteed attack outcomes. * Battle-stat estimate over 30 days old.'
export const PREWAR_RULES = {
  version: 6, strengthAdvantage: {numerator:6,denominator:5,percent:20}, estimateMaxAge: 30*86400, rosterMaxAge: 300, contextMaxAge: 180,
  minimumSample: 10, minimumCoverage: .7, maximumCoverageGap: .15,
  bands: [1e6,1e7,1e8,1e9], bandLabels: ['Under 1m','1m–10m','10m–100m','100m–1b','1b+'],
  matchupLegend: STRENGTH_LEGEND,
  legend: STRENGTH_LEGEND,
} as const
export interface PrewarContext {
  warId:number; own:{id:number;name:string}; opponent:{id:number;name:string}
  start:number|null; status:'scheduled'|'active'; observedAt:number
}
export interface EvidenceMember {
  id:number;name:string;estimate:number|null;estimateAt:number|null
  source:'ffscouter-public-bss'|'unavailable';presence:'online'|'idle'|'offline'|'unknown';state:string
}
export interface EvidenceRoster {factionId:number;observedAt:number;members:EvidenceMember[]}
export interface PrewarInput {context:PrewarContext;rosters:EvidenceRoster[];bssUnavailable?:boolean;bssObservedAt?:number;officialReports?:PublicWarReport[];historyIssues?:string[]}
export interface PrewarMember extends EvidenceMember {
  freshness:'recent'|'stale'|'unknown';homeHigher:number;homeComparable:number;homeExposed:number
}
export interface StrengthSummary {
  roster:number;estimated:number;recent:number;stale:number;unknown:number;unknownFreshness:number;coverage:number
  knownCoverage:number;knownMedian:number|null;knownQ1:number|null;knownQ3:number|null;knownTop5:number|null;knownTop10:number|null;knownBands:number[];
  median:number|null;q1:number|null;q3:number|null;top5:number|null;top10:number|null;bands:number[]
}
export interface FactionComparison {
  id:number;name:string;observedAt:number|null;rosterSource:string;rosterStale:boolean;summary:StrengthSummary
  members:PrewarMember[];presence:Record<string,number>|null;travelling:number|null
}
export interface ActivityHour {hour:number;homeCoverage:number;opponentCoverage:number;homeActive:number;opponentActive:number}
export interface WarHistory {
  warId:number;factionId:number;opponent:string;start:number;end:number;outcome:string;score:number;opponentScore:number
  top5Share?:number|null;top10Share?:number|null;duration?:number;contributors?:PublicWarMember[];
  scoringMembers:number|null;rosterInReport:number|null;attacks:number|null;source:string
}
export interface PublicWarMember {id:number;name:string;attacks:number;score:number}
export interface PublicWarReport {id:number;start:number;end:number;winner:number;factions:{id:number;name:string;score:number;attacks:number;members:PublicWarMember[]}[]}
export interface RecurringFighter {id:number;name:string;warsScored:number;top5Wars:number;attacks:number;score:number;currentMember:boolean;estimate:number|null;estimateAt:number|null;byWar:{warId:number;attacks:number;score:number}[]}
export interface HistoryOverview {factionId:number;wars:number;wins:number;losses:number;draws:number;meanDuration:number|null;meanParticipation:number|null;meanTop5Share:number|null;meanTop10Share:number|null;recurring:RecurringFighter[]}
export interface ActivityProfile {utcHour:number;days:number;windows:number;homeActive:number;opponentActive:number;homeCoverage:number;opponentCoverage:number;homeAdvantageDays:number;difference:number;homeHighDays:number;homeLowDays:number;opponentHighDays:number;opponentLowDays:number}
export interface ActivityFreshness {homeObservedAt:number|null;opponentObservedAt:number|null;latestEligibleHour:number|null;latestCompleteHour:number|null;missingHours:number;incompleteHours:number;exportedAt?:number}
export interface ActivityPeriod{startHour:number;label:string;homeActive:number|null;opponentActive:number|null;difference:number|null;days:number;hours:number;warStart:boolean}
export interface ActivityAnalysis {periods?:ActivityPeriod[];freshness?:ActivityFreshness;status:string;hours:ActivityHour[];windowStart:number|null;windowEnd:number;startSource:string;retentionDays:number;days:number;matchedHours:number;availableHours:number;profiles:ActivityProfile[];daily:ActivityDay[];warStartHour:number|null;patterns:string[];saturdayObserved:boolean;sundayObserved:boolean}
export interface PrewarSnapshot {
  id:string;generatedAt:number;bssObservedAt:number|null;expiresAt:number;context:PrewarContext;home:FactionComparison;opponent:FactionComparison
  comparable:boolean;findings:string[];experience?:ExperienceComparison;activity:ActivityAnalysis;history:WarHistory[];historyOverview:HistoryOverview[]
  notices:string[];demo:string|null;sources:string[];rules:typeof PREWAR_RULES
}
export type PrewarLoader = (signal?:AbortSignal)=>Promise<PrewarInput|null>
export function shortBs(n:number|null):string {
  return n===null?'Unknown':new Intl.NumberFormat('en-GB',{notation:'compact',maximumSignificantDigits:3}).format(n).replace('bn','b')
}
export function prewarFilename(s:PrewarSnapshot):string {
  return 'HONJIN-PREWAR-INTELLIGENCE-'+(s.demo?'LOCAL-':'REAL-')+s.opponent.name.replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'')+(s.demo?.startsWith('EVIDENCE ONLY')?'-EVIDENCE-ONLY':'')+'-'+new Date(s.generatedAt*1000).toISOString().slice(0,10)+'.pdf'
}

export const PERSONAL_FIELDS={
 'attacking.faction.ranked_war_hits':'Lifetime Ranked War Hits','attacking.attacks.won':'Lifetime Attacks Won','attacking.attacks.lost':'Lifetime Attacks Lost','attacking.defends.won':'Lifetime Defends Won','attacking.defends.lost':'Lifetime Defends Lost','attacking.attacks.assist':'Lifetime Attacks Assisted','attacking.damage.total':'Lifetime Attack Damage','other.activity.time':'Time Played (seconds)','other.activity.streak.current':'Current Activity Streak','other.activity.streak.best':'Best Activity Streak','other.ranked_war_wins':'Lifetime Ranked War Wins',
}as const
export type PersonalField=keyof typeof PERSONAL_FIELDS
export interface PublicPersonalSnapshot{playerId:number;retrievedAt:number;sourceAsOf:null;cacheDay:string;source:'torn-v2-public-personalstats';category:'popular';status:'complete'|'partial';values:Record<PersonalField,number|null>;unavailable:PersonalField[]}
export interface ExperiencePlayer{id:number;name:string;factionId:number;estimate:number|null;estimateAt:number|null;personal:PublicPersonalSnapshot|null;previous:PublicPersonalSnapshot|null;changes:Partial<Record<PersonalField,number>>;historyHits:number;historyScore:number;warsScored:number;top5Appearances:number}
export interface ExperienceFaction{id:number;name:string;roster:number;available:number;fresh:number;older:number;partial:number;median:Record<PersonalField,number|null>;totals:Record<PersonalField,number|null>;experienceBands:number[];unknownExperience:number;extensiveExperience:number}
export interface ExperienceComparison{players:ExperiencePlayer[];factions:ExperienceFaction[];progress:{total:number;available:number;fresh:number;pending:number;failed:number};findings:string[];definitions:string}
export interface ActivityDay{date:string;hours:number;homeActive:number|null;opponentActive:number|null;difference:number|null;homeCoverage:number|null;opponentCoverage:number|null}

export type StrengthClass='scathe-stronger'|'similar'|'opponent-stronger'|'unknown'
// Inclusive reciprocal 6:5 boundary. Integer BSS uses exact safe cross-products.
// Decimal/scientific values fall back to their lossless decimal representation,
// so e.g. 0.12 vs 0.10 is a boundary, not a floating-point rounding artefact.
function atLeastAdvantage(a:number,b:number):boolean{
 const d=PREWAR_RULES.strengthAdvantage.denominator,n=PREWAR_RULES.strengthAdvantage.numerator
 const left=a*d,right=b*n
 if(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&Number.isSafeInteger(left)&&Number.isSafeInteger(right))return left>=right
 const parts=(value:number)=>{const [coefficient,exponent='0']=String(value).toLowerCase().split('e'),decimals=coefficient.split('.')[1]?.length??0;return{units:BigInt(coefficient.replace('.','')),exponent:Number(exponent)-decimals}}
 const x=parts(a),y=parts(b),shift=x.exponent-y.exponent
 return shift>=0?x.units*BigInt(d)*10n**BigInt(shift)>=y.units*BigInt(n):x.units*BigInt(d)>=y.units*BigInt(n)*10n**BigInt(-shift)
}
export function classifyEstimatedStrength(s:number|null|undefined,o:number|null|undefined):StrengthClass{
 if(typeof s!=='number'||typeof o!=='number'||!Number.isFinite(s)||!Number.isFinite(o)||s<=0||o<=0)return'unknown'
 return atLeastAdvantage(s,o)?'scathe-stronger':atLeastAdvantage(o,s)?'opponent-stronger':'similar'
}

// Equal days, not equal raw samples: one day with three retained hours has the
// same weight as another day with only one. Eligible hours already match sides.
export function threeHourActivity(hours:ActivityHour[],warStartHour:number|null):ActivityPeriod[]{
 const unique=[...new Map(hours.map(h=>[h.hour,h])).values()]
 return Array.from({length:8},(_,i)=>{const startHour=i*3,rows=unique.filter(h=>{const hour=new Date(h.hour*1000).getUTCHours();return hour>=startHour&&hour<startHour+3}),days=new Map<string,ActivityHour[]>()
  for(const h of rows){const date=new Date(h.hour*1000).toISOString().slice(0,10),d=days.get(date)??[];d.push(h);days.set(date,d)}
  const mean=(key:'homeActive'|'opponentActive')=>days.size?[...days.values()].reduce((sum,day)=>sum+day.reduce((n,h)=>n+h[key],0)/day.length,0)/days.size:null
  const homeActive=mean('homeActive'),opponentActive=mean('opponentActive')
  return{startHour,label:String(startHour).padStart(2,'0')+':00–'+String((startHour+3)%24).padStart(2,'0')+':00',homeActive,opponentActive,difference:homeActive===null||opponentActive===null?null:homeActive-opponentActive,days:days.size,hours:rows.length,warStart:warStartHour!==null&&warStartHour>=startHour&&warStartHour<startHour+3}
 })
}
