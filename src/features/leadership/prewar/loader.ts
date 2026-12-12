import type {HonjinRuntime} from '../../../app/runtime'
import type {PrewarContext,PrewarInput,PublicWarReport} from './contract'
import {LinkedOpponentChanged} from '../client'
import {normalisePlayerPresence} from '../../../intel/presence'
export async function loadPrewarInput(runtime:HonjinRuntime,caller:number,options:{cachedReports?:PublicWarReport[];skipHistory?:boolean;signal?:AbortSignal;loadHistory?:(context:PrewarContext)=>Promise<{reports:PublicWarReport[];issues?:string[]}>}={}):Promise<PrewarInput|null> {
  options.signal?.throwIfAborted()
  const war=await runtime.loadCurrentWar(48572)
  options.signal?.throwIfAborted()
  if(!war||!['scheduled','active'].includes(war.status)||war.ownFaction.id!==48572)return null
  const context:PrewarContext={warId:war.warId,own:{id:48572,name:war.ownFaction.name},opponent:{id:war.enemyFaction.id,name:war.enemyFaction.name},start:war.startsAt,status:war.status as 'scheduled'|'active',observedAt:war.observedAt}
  // Repair/corroborate backend context before history or roster collection.
  const prepared=await options.loadHistory?.(context)
  options.signal?.throwIfAborted()
  const rosters=await Promise.all([runtime.loadFactionRoster(48572,'visible-spy'),runtime.loadFactionRoster(war.enemyFaction.id,'visible-spy')])
  options.signal?.throwIfAborted()
  const ids=rosters.flatMap(r=>r.members.map(m=>m.id))
  // Existing runtime batches public BSS, shares in-flight work and enforces its
  // existing provider budget. No personal FF or current user's actual BS enters.
  const intel=await runtime.loadBattleIntel(caller,ids,'visible-spy').catch(()=>null)
  const byId=new Map(intel?.intel.map(i=>[i.playerId,i])??[])
  options.signal?.throwIfAborted()
  const reports=new Map((prepared?.reports??options.cachedReports??[]).map(r=>[r.id,r]));const historyIssues:string[]=[...(prepared?.issues??[])]
  if(!options.skipHistory&&runtime.loadRankedWarHistory&&runtime.loadRankedWarReport){
    for(const factionId of [48572,war.enemyFaction.id]){
      try{const selected=new Map<number,{id:number;start:number}>()
        for(let page=0;page<3&&selected.size<5;page++){
          const rows=await runtime.loadRankedWarHistory(factionId,page*20)
          for(const r of rows)if(r.end>0&&r.end<=Date.now()/1000&&r.factions.some(f=>f.id===factionId))selected.set(r.id,r)
          if(rows.length<20)break
        }
        for(const row of [...selected.values()].sort((a,b)=>b.start-a.start).slice(0,5))if(!reports.has(row.id))reports.set(row.id,await runtime.loadRankedWarReport(row.id))
      }catch{historyIssues.push(`Public war history is incomplete for faction ${factionId}; available cached reports are retained.`)}
    }
  }
  const selectedReports=new Map<number,PublicWarReport>()
  for(const factionId of [48572,war.enemyFaction.id])for(const report of [...reports.values()].filter(r=>r.factions.some(f=>f.id===factionId)).sort((a,b)=>b.start-a.start).slice(0,5))selectedReports.set(report.id,report)
  // Revalidate the current linkage after a long, budget-queued history refresh.
  const latest=Date.now()/1000-war.observedAt>120?await runtime.loadCurrentWar(48572):war
  options.signal?.throwIfAborted()
  if(!latest||!['scheduled','active'].includes(latest.status)||latest.warId!==war.warId||latest.enemyFaction.id!==war.enemyFaction.id)throw new LinkedOpponentChanged('The linked Ranked War opponent changed or the war ended. Refresh intelligence for the current matchup.')
  return {bssObservedAt:intel?.observedAt,officialReports:[...selectedReports.values()],historyIssues,bssUnavailable:intel===null,context:{...context,start:latest.startsAt,status:latest.status as 'scheduled'|'active',observedAt:latest.observedAt},rosters:rosters.map(r=>({factionId:r.factionId,observedAt:r.observedAt,members:r.members.map(m=>{const b=byId.get(m.id),estimate=b?.source==='ffscouter-public-bss'&&b.estimatedBattleStats!==null&&b.estimatedBattleStats>0?b.estimatedBattleStats:null;return{id:m.id,name:m.name,estimate,estimateAt:estimate?b!.updatedAt:null,source:estimate?'ffscouter-public-bss':'unavailable',presence:normalisePlayerPresence(m.status.lastAction.status),state:m.status.state}})}))}
}
