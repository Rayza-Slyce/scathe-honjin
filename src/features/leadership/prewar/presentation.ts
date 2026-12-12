import{shortBs,PREWAR_RULES,type WarHistory,type PrewarMember}from'./contract'
export const number=(n:number)=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:0}).format(n)
export const score=(n:number,decimals=2)=>new Intl.NumberFormat('en-GB',{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(n)
export const percent=(n:number|null|undefined)=>n==null?'Unknown':`${(n*100).toFixed(1)}%`
export const day=(n:number)=>new Date(n*1000).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
export const utc=(n:number|null)=>n?`${day(n)}, ${new Date(n*1000).toISOString().slice(11,16)} UTC`:'Unknown'
export const duration=(n:number|null|undefined)=>n==null?'Unknown':`${n>=86400?`${Math.floor(n/86400)}d `:''}${Math.floor(n%86400/3600)}h ${Math.floor(n%3600/60)}m`
export const warLabel=(w:WarHistory)=>`${w.opponent} · ${day(w.start)}`
export const freshness=(m:Pick<PrewarMember,'estimate'|'estimateAt'|'freshness'>)=>m.estimate===null?'No estimate':m.freshness==='recent'?'Recent':m.freshness==='stale'?'Older than 30 days':'Update date unknown'
export const MATCHUP_LEGEND=PREWAR_RULES.matchupLegend

export const warRecord=(wins:number,losses:number)=>`${wins} win${wins===1?'':'s'} / ${losses} loss${losses===1?'':'es'}`

// Keep the highest cumulative scorers visible even if they fought fewer wars.
export function leadingContributors<T extends{id:number;score:number}>(members:T[],count:number):T[]{
 const ids=new Set(members.toSorted((a,b)=>b.score-a.score||a.id-b.id).slice(0,Math.min(3,count)).map(m=>m.id))
 for(const m of members){if(ids.size>=count)break;ids.add(m.id)}
 return members.filter(m=>ids.has(m.id))
}

export function topWarContributors<T extends{currentMember:boolean;score:number;attacks:number;warsScored:number;top5Wars:number;id:number}>(members:T[],count=5):T[]{return members.filter(m=>m.currentMember&&(m.score>0||m.attacks>0)).toSorted((a,b)=>b.score-a.score||b.attacks-a.attacks||b.warsScored-a.warsScored||b.top5Wars-a.top5Wars||a.id-b.id).slice(0,count)}

export const ESTIMATE_NOTE='* Battle-stat estimate over 30 days old.'
export function estimatedBs(value:number|null,updatedAt:number|null,generatedAt:number){return shortBs(value)+(value!==null&&updatedAt!==null&&updatedAt>0&&generatedAt-updatedAt>30*86400?'*':'')}
export function currentRecurring(s:import('./contract').PrewarSnapshot,factionId:number){const f=[s.home,s.opponent].find(f=>f.id===factionId),ids=new Set(f?.members.map(m=>m.id));return(s.historyOverview.find(h=>h.factionId===factionId)?.recurring??[]).filter(m=>ids.has(m.id)).map(m=>({...m,currentMember:true}))}
