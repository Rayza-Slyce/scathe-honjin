import type{PrewarSnapshot}from'./contract'
export const EASY_TARGETS_TITLE='Easy Targets — By Estimated Battle Stats'
export const EASY_TARGETS_NOTE='Players with comparatively low estimated battle stats. Actual attack outcomes may vary.'
export const FIGHTER_METHOD='Current opponent roster only. Select the top two available battle-stat estimates, top two previous-five-war scores, top two repeated top-five scorers (at least two appearances), and top two lifetime Ranked War hit counts (at least 1,000). Merge duplicate players. If fewer than five qualify, add available top-five estimate or historical-score leaders. Ties use Torn ID; no combined rating is calculated.'
export function keyOpponentFighters(s:PrewarSnapshot){
 const history=new Map(s.historyOverview.find(h=>h.factionId===s.opponent.id)?.recurring.map(p=>[p.id,p])??[]),experience=new Map(s.experience?.players.filter(p=>p.factionId===s.opponent.id).map(p=>[p.id,p])??[])
 const rows=s.opponent.members.map(m=>{const h=history.get(m.id),e=experience.get(m.id);return{...m,lifetimeHits:e?.personal?.values['attacking.faction.ranked_war_hits']??null,statsRetrievedAt:e?.personal?.retrievedAt??null,hits:h?.attacks??null,warScore:h?.score??null,top5:h?.top5Wars??0,reasons:[]as string[]}})
 const strength=rows.filter(p=>p.estimate!==null).toSorted((a,b)=>b.estimate!-a.estimate!||a.id-b.id),scores=rows.filter(p=>(p.warScore??0)>0).toSorted((a,b)=>b.warScore!-a.warScore!||a.id-b.id),repeated=rows.filter(p=>p.top5>=2).toSorted((a,b)=>b.top5-a.top5||(b.warScore??0)-(a.warScore??0)||a.id-b.id),lifetime=rows.filter(p=>(p.lifetimeHits??0)>=1000).toSorted((a,b)=>b.lifetimeHits!-a.lifetimeHits!||a.id-b.id)
 const chosen=new Map<number,typeof rows[number]>()
 const add=(p:typeof rows[number],reason:string)=>{if(!chosen.has(p.id)&&chosen.size>=8)return;chosen.set(p.id,p);if(!p.reasons.includes(reason))p.reasons.push(reason)}
 for(const [group,reason]of[[strength,'Strongest known fighter (estimated)'],[scores,'Leading scorer in the previous five wars'],[repeated,'Repeated top-five scorer'],[lifetime,'Extensive Ranked War experience']]as const)for(const p of group.slice(0,2))add(p,reason)
 for(const p of [...strength.slice(0,5),...scores.slice(0,5)]){if(chosen.size>=5)break;add(p,strength.slice(0,5).some(x=>x.id===p.id)?'Top-five known battle-stat estimate':'Top-five historical war score')}
 // Add every qualifying fact to an already-selected row without duplication.
 for(const p of chosen.values()){if(p.top5>=2)add(p,'Repeated top-five scorer');if((p.lifetimeHits??0)>=1000)add(p,'Extensive Ranked War experience')}
 return [...chosen.values()]
}

export function easyTargets(s:PrewarSnapshot){return s.opponent.members.filter(m=>m.estimate!==null).toSorted((a,b)=>a.estimate!-b.estimate!).slice(0,10)}
