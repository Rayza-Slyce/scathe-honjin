import{keyOpponentFighters,EASY_TARGETS_TITLE,EASY_TARGETS_NOTE,easyTargets}from'./fighters'
import {PDFDocument,rgb,type PDFPage} from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import {shortBs,prewarFilename,type PrewarSnapshot,type RecurringFighter,type PersonalField} from './contract'
import{day,utc,percent,duration,score,number,estimatedBs,ESTIMATE_NOTE,currentRecurring,MATCHUP_LEGEND,warRecord,leadingContributors,topWarContributors}from'./presentation'
import{activityView,pointGap,ACTIVITY_NOTE}from'./activity-view'
const W=841.89,H=595.28,M=30,C=W-60
const ink=rgb(.09,.13,.18),muted=rgb(.35,.4,.46),accent=rgb(.61,.12,.23),green=rgb(.18,.48,.36),light=rgb(.94,.95,.97),white=rgb(1,1,1)
export async function createPrewarPdf(s:PrewarSnapshot):Promise<Uint8Array>{
 const doc=await PDFDocument.create();doc.registerFontkit(fontkit)
 const get=async(path:string)=>{const r=await fetch(path);if(!r.ok)throw new Error('Report artwork unavailable');return new Uint8Array(await r.arrayBuffer())}
 const [regular,bold,art]=await Promise.all([get('/assets/report-fonts/DejaVuSans.ttf'),get('/assets/report-fonts/DejaVuSans-Bold.ttf'),get('/assets/scathe-banner.jpg')])
 const normal=await doc.embedFont(regular,{subset:true}),strong=await doc.embedFont(bold,{subset:true}),banner=await doc.embedJpg(art)
 let page:PDFPage,y=0,title=''
 const text=(v:unknown,x:number,top:number,size=9,b=false,color=ink)=>page.drawText(String(v),{x,y:H-top-size,font:b?strong:normal,size,color})
 const box=(x:number,top:number,w:number,h:number,color=light)=>page.drawRectangle({x,y:H-top-h,width:w,height:h,color})
 const lines=(value:string,width:number,size:number,b=false)=>{const result:string[]=[];for(const paragraph of value.split('\n')){let line='';for(let word of paragraph.split(/\s+/)){while((b?strong:normal).widthOfTextAtSize(word,size)>width){let n=word.length-1;while(n>1&&(b?strong:normal).widthOfTextAtSize(word.slice(0,n),size)>width)n--;if(line){result.push(line);line=''}result.push(word.slice(0,n));word=word.slice(n)}const next=line?line+' '+word:word;if((b?strong:normal).widthOfTextAtSize(next,size)>width&&line){result.push(line);line=word}else line=next}result.push(line)}return result}
 const wrap=(value:string,x:number,top:number,width=C,size=9,b=false)=>{const ls=lines(value,width,size,b);ls.forEach((v,i)=>text(v,x,top+i*size*1.3,size,b));return top+ls.length*size*1.3}
 const next=(name:string)=>{title=name;page=doc.addPage([W,H]);page.drawImage(banner,{x:M,y:H-45,width:110,height:25});text('PRE-WAR INTELLIGENCE',155,24,15,true);text(s.demo?'SYNTHETIC TEST DATA':'SCATHE LEADERSHIP · PRIVATE',W-223,28,8,true,s.demo?accent:muted);box(M,56,C,2,accent);text(name,M,68,13,true);text(`${s.home.name} [${s.home.id}] vs ${s.opponent.name} [${s.opponent.id}]`,M,89,9,false,muted);y=111;if(s.demo)text('Synthetic data - for layout testing only',M,101,7.5,true,accent)}
 const paragraph=(value:string,size=9)=>{const height=lines(value,C,size).length*size*1.3;if(y+height>H-45)next(title.endsWith(' (continued)')?title:title+' (continued)');y=wrap(value,M,y,C,size);y+=8}
 const heading=(value:string)=>{text(value,M,y,11,true);y+=22}
 const table=(heads:string[],rows:string[][],widths:number[],minHeight=22,font=8.6)=>{
  if(widths.length!==heads.length||Math.abs(widths.reduce((a,b)=>a+b,0)-C)>1)throw new Error('Invalid report column widths')
  const headLines=heads.map((v,i)=>lines(v,widths[i]-12,8.5,true)),headHeight=Math.max(26,Math.max(...headLines.map(l=>l.length))*11+12)
  const header=()=>{box(M,y,C,headHeight,ink);let x=M;headLines.forEach((ls,i)=>{ls.forEach((v,j)=>text(v,x+6,y+6+j*11,8.5,true,white));x+=widths[i]});y+=headHeight}
  if(y+headHeight+minHeight>H-45)next(title.endsWith(' (continued)')?title:title+' (continued)');header()
  for(const [j,row]of rows.entries()){
   const cells=row.map((v,i)=>lines(v,widths[i]-12,font,i===0)),height=Math.max(minHeight,Math.max(...cells.map(l=>l.length))*font*1.25+10)
   if(y+height>H-45){next(title.endsWith(' (continued)')?title:title+' (continued)');header()}
   if(j%2===0)box(M,y,C,height)
   let x=M;cells.forEach((ls,i)=>{ls.forEach((v,k)=>text(v,x+6,y+5+k*font*1.25,font,i===0));x+=widths[i]});y+=height
  }
  y+=12
 }
 const h=s.home.summary,e=s.opponent.summary
 next('Matchup Overview & Estimated Battle Stats')
 text(`${s.context.status.toUpperCase()} · War starts ${utc(s.context.start)}`,M,y,9,false,muted);y+=20
 table(['Comparison','SCATHE','Opponent'],[
 ['Members with estimates / roster',`${h.estimated} / ${h.roster} (${percent(h.knownCoverage)})`,`${e.estimated} / ${e.roster} (${percent(e.knownCoverage)})`],
 ['Median / middle 50% of known estimates',`${shortBs(h.knownMedian)} / ${shortBs(h.knownQ1)}–${shortBs(h.knownQ3)}`,`${shortBs(e.knownMedian)} / ${shortBs(e.knownQ1)}–${shortBs(e.knownQ3)}`],
 ['Top 5 / top 10 known estimates combined',`${shortBs(h.knownTop5)} / ${shortBs(h.knownTop10)}`,`${shortBs(e.knownTop5)} / ${shortBs(e.knownTop10)}`],
 ],[270,256,C-526],20,8.5)
 text(s.comparable?'Known estimates cover both factions well.':'Some estimates are missing; compare the known players below.',M,y,9,true,accent);y+=23
 if(s.experience){text(`Public Personal Statistics: ${s.experience.progress.available}/${s.experience.progress.total} members available${s.experience.progress.available===0?' — awaiting secure local collection':''}.`,M,y,8.2,false,muted);y+=16}
 const start=y;let fy=y+22;text('Key Findings',M,start,11,true)
 for(const finding of s.findings.slice(0,6)){fy=wrap('• '+finding,M,fy,475,8.5);fy+=5}
 const tx=M+500;text('Estimated strength bands',tx,start,9.5,true)
 s.rules.bandLabels.forEach((label,i)=>{box(tx,start+24+i*25,C-500,23);text(label,tx+5,start+30+i*25,8.5,true);text(String(h.bands[i]),tx+115,start+30+i*25,8.5);text(String(e.bands[i]),tx+200,start+30+i*25,8.5)})
 text('SCATHE                Opponent',tx+108,start+155,7.5,false,muted)
 if(fy>H-65)throw new Error('Overview findings exceed the readable page area')
 wrap(ESTIMATE_NOTE+' Public estimates retrieved '+utc(s.bssObservedAt)+'.',M,H-65,C,8)
 wrap('Rosters observed: SCATHE '+utc(s.home.observedAt)+'; opponent '+utc(s.opponent.observedAt)+'.',M,H-50,C,7.8)
 next('Strongest Known Opponents')
 paragraph('The ten highest public battle-stat estimates on the current roster.')
 const known=[...s.opponent.members].filter(m=>m.estimate!==null).sort((a,b)=>b.estimate!-a.estimate!)
 table(['Opponent / Torn ID','Estimated\nBattle Stats','Estimate\nUpdated','SCATHE\nStronger','Similar Estimated\nStrength','Opponent\nStronger'],known.slice(0,10).map(m=>[`${m.name} [${m.id}]`,estimatedBs(m.estimate,m.estimateAt,s.generatedAt),m.estimateAt?day(m.estimateAt):'Unknown',number(m.homeHigher),number(m.homeComparable),number(m.homeExposed)]),[210,110,130,105,120,C-675],25,8.6)
 if(!known.length)paragraph('No public battle-stat estimates are available. Unscouted members are not assumed to be weak.')
 paragraph(s.rules.matchupLegend??s.rules.legend??MATCHUP_LEGEND,9)
 const endFinding=s.findings.find(f=>f.startsWith('The ten strongest'));if(endFinding)paragraph(endFinding,9)
 next('Key Opponent Fighters')
 paragraph('Current opponents with leading battle-stat estimates, war scores or Ranked War experience.',8.8)
 table(['Player / Torn ID','Estimated Battle Stats / Updated','Lifetime Ranked War Hits','Previous 5: Scoring Hits','Previous 5: War Score','Reason for Inclusion'],keyOpponentFighters(s).map(p=>[`${p.name} [${p.id}]`,`${estimatedBs(p.estimate,p.estimateAt,s.generatedAt)}\n${p.estimateAt?day(p.estimateAt):'Date unknown'}`,p.lifetimeHits===null?'Unknown':number(p.lifetimeHits),p.hits===null?'Unknown':number(p.hits),p.warScore===null?'Unknown':score(p.warScore),p.reasons.join('; ')]),[160,150,100,85,85,C-580],28,8.5)
 paragraph(ESTIMATE_NOTE,8)
 next(EASY_TARGETS_TITLE)
 paragraph(EASY_TARGETS_NOTE)
 paragraph('Lowest known estimates, in ascending order. Counts compare these players with SCATHE’s known estimates.',8.5)
 const lower=easyTargets(s)
 table(['Opponent / Torn ID','Estimated\nBattle Stats','Estimate\nUpdated','SCATHE Members\nEstimated Stronger','Similar Estimated\nStrength'],lower.map(m=>[`${m.name} [${m.id}]`,estimatedBs(m.estimate,m.estimateAt,s.generatedAt),m.estimateAt?day(m.estimateAt):'Unknown',number(m.homeHigher),number(m.homeComparable)]),[220,110,120,180,C-630],23,8.7)
 const gaps=s.opponent.members.filter(m=>m.estimate===null)
 paragraph(`Members still needing an estimate (${gaps.length}): `+(gaps.length?gaps.map(m=>`${m.name} [${m.id}]`).join('; '):'None.'),8.8)
 for(const f of s.findings.filter(f=>f.includes('Review protection plans')||f.startsWith('Opponent intelligence gaps')))paragraph(f,9)
 next('Previous Five Completed Ranked Wars')
 paragraph('Final scores are shown in the order faction / opponent. These wars involved different opponents and rosters; results are not a direct prediction for this matchup.',8.8)
 for(const faction of [s.opponent,s.home]){
  const o=s.historyOverview.find(o=>o.factionId===faction.id),rows=s.history.filter(w=>w.factionId===faction.id).slice(0,5)
  heading(`${faction.name}: ${o?.wars?warRecord(o.wins,o.losses):'results unavailable'}`)
  text(`Average war length ${duration(o?.meanDuration)} · Members Who Scored ${percent(o?.meanParticipation)} · Top 5 / top 10 share ${percent(o?.meanTop5Share)} / ${percent(o?.meanTop10Share)}`,M,y,8.5,false,muted);y+=20
  table(['Opposing Faction','War Started','Result','Final War Score','War Length','Members\nWho Scored','Top 5 / Top 10\nScore Share'],rows.map(w=>[w.opponent,day(w.start),w.outcome,`${number(w.score)} / ${number(w.opponentScore)}`,duration(w.duration),`${w.scoringMembers} of ${w.rosterInReport}`,`${percent(w.top5Share)} / ${percent(w.top10Share)}`]),[172,103,48,125,92,92,C-632],21,8.4)
  if(!rows.length)paragraph('No completed official reports are available for this faction.')
 }
 paragraph('Historical results include everyone who fought at the time. Score shares use recorded member war scores.',8)
 next('Leading & Recurring Scoring Members')
 const contributors=(factionId:number,label:string,count:number)=>{
  const o=s.historyOverview.find(o=>o.factionId===factionId)
  heading(label)
  const current=currentRecurring(s,factionId)
  table(['Player / Torn ID','Wars\nScored','Top 5\nAppearances','Scoring\nHits','Total\nWar Score','Estimated\nBattle Stats','Estimate Updated'],(factionId===s.home.id?topWarContributors(current,count):leadingContributors(current,count)).map(m=>[`${m.name} [${m.id}]`,`${m.warsScored} of ${o!.wars}`,number(m.top5Wars),number(m.attacks),score(m.score),estimatedBs(m.estimate,m.estimateAt,s.generatedAt),m.estimateAt?day(m.estimateAt):'Unknown']),[190,65,90,80,110,120,C-655],20,8.4);y-=12
 }
 contributors(s.opponent.id,s.opponent.name+' — leading and recurring members',10)
 const topCount=topWarContributors(currentRecurring(s,s.home.id)).length
 contributors(s.home.id,topCount===5?'SCATHE — Top 5 War Contributors':`SCATHE — ${topCount} Current War Contributors Available`,5)
 paragraph('Current members only. Historical scores are from the five previous wars. '+ESTIMATE_NOTE+'',7.6)
 next('Member War Score by Opposing Faction')
 const warScores=(factionId:number,label:string)=>{
  const wars=s.history.filter(w=>w.factionId===factionId).slice(0,5)
  heading(label)
  table(['Player / Torn ID',...Array.from({length:5},(_,i)=>wars[i]?`${wars[i].opponent}\n${day(wars[i].start)}`:'No report')],currentRecurring(s,factionId).slice(0,6).map((m:RecurringFighter)=>[`${m.name} [${m.id}]`,...Array.from({length:5},(_,i)=>{const w=wars[i],value=w?m.byWar.find(b=>b.warId===w.warId):null;return value?score(value.score):'—'})]),[180,...Array<number>(5).fill((C-180)/5)],22,9)
 }
 warScores(s.opponent.id,s.opponent.name+' — six recurring scorers')
 warScores(s.home.id,'SCATHE — six recurring scorers')
 paragraph('Each value is the member’s official war score against the named faction. A dash means no scoring record in that report. Opponent names and dates refer to the same five wars shown on the previous pages.',8.5)
 next('Activity at a Glance')
 const a=s.activity,av=activityView(a),cardW=(C-24)/4
 for(const[cidx,c]of av.cards.entries()){
  const x=M+cidx*(cardW+8);box(x,y,cardW,72);text(c.title,x+8,y+8,8.2,true,muted);wrap(c.value,x+8,y+25,cardW-16,10,true);wrap(c.detail,x+8,y+44,cardW-16,8)
 }
 y+=88
 const chartY=y,right=M+500,rightW=C-500
 text('Observed Activity by UTC Period',M,y,10,true);text('Day by Day',right,y,10,true);y+=21
 text('UTC Period',M,y,8,true);text('SCATHE (green) / opponent (red)',M+100,y,8,true);text('Gap',M+375,y,8,true);text('Days',M+448,y,8,true);y+=18
 for(const p of av.periods){
  if(p.warStart)box(M,y-3,480,29,rgb(.98,.92,.94))
  text(p.label,M+3,y+5,8.6,p.warStart);if(p.warStart)text('War-start period',M+3,y+17,6.8,false,accent)
  if(p.days){
   box(M+103,y,190,7);box(M+103,y,190*p.homeActive!,7,green);box(M+103,y+13,190,7);box(M+103,y+13,190*p.opponentActive!,7,accent)
   text(percent(p.homeActive),M+305,y-2,8.5,true,green);text(percent(p.opponentActive),M+305,y+11,8.5,true,accent);text(pointGap(p.difference),M+375,y+5,8.2);text(p.days,M+453,y+5,8.5)
  }else{text('Not observed',M+103,y+5,8.5,false,muted);text('—',M+375,y+5,8.5);text('—',M+453,y+5,8.5)}
  y+=30
 }
 const cols=[0,65,120,180,235],sizes=[65,55,60,55,rightW-235],dailyHeads=['Date','SCATHE','Opponent','Gap','Hours']
 const dy=chartY+21;box(right,dy-3,rightW,25,ink);dailyHeads.forEach((h,i)=>text(h,right+cols[i]+3,dy+4,7.3,true,white))
 for(const [i,d]of av.daily.entries()){
  const top=dy+22+i*25;if(i%2===0)box(right,top,rightW,25)
  const vals=[new Date(d.date+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short'}),percent(d.homeActive),percent(d.opponentActive),d.difference===null?'—':`${d.difference>0?'+':''}${(d.difference*100).toFixed(1)}`,String(d.hours)]
  vals.forEach((v,j)=>wrap(v,right+cols[j]+3,top+6,sizes[j]-6,7.3,j===0))
 }
 wrap('Gap = SCATHE minus opponent, in percentage points.',right,dy+27+av.daily.length*25,rightW,7.5)
 y=Math.max(y+8,dy+55+av.daily.length*25)
 paragraph(`${a.days} observed days · ${a.matchedHours} matching hours. ${a.days<2?'A recurring pattern is not established. ':''}${!a.saturdayObserved?'No Saturday comparison available.':''}`,8)
 paragraph(ACTIVITY_NOTE,8)
 if(a.freshness)paragraph(`Latest observations: ${utc(Math.min(a.freshness.homeObservedAt??0,a.freshness.opponentObservedAt??0))}. Latest complete activity hour: ${utc(a.freshness.latestEligibleHour)}.`,7.5)

 const exp=s.experience
 if(exp){
  const RW:PersonalField='attacking.faction.ranked_war_hits',AW:PersonalField='attacking.attacks.won',AL:PersonalField='attacking.attacks.lost',DW:PersonalField='attacking.defends.won',DL:PersonalField='attacking.defends.lost'
  const v=(n:number|null|undefined)=>n==null?'—':number(n)
  next('Player Experience & Combat History')
  paragraph(`Public Personal Statistics available for ${exp.progress.available}/${exp.progress.total} current members. Lifetime counters are separate from scoring in the previous five wars.`,9)
  table(['Comparison','SCATHE','Opponent'],[
   ['Members with public statistics',...exp.factions.map(f=>`${f.available} / ${f.roster}`)],
   ['Median Lifetime Ranked War Hits',...exp.factions.map(f=>v(f.median[RW]))],
   ['Median Lifetime Attacks Won / Lost',...exp.factions.map(f=>`${v(f.median[AW])} / ${v(f.median[AL])}`)],
   ['Median Lifetime Defends Won / Lost',...exp.factions.map(f=>`${v(f.median[DW])} / ${v(f.median[DL])}`)],
   ['Members with 1,000+ Lifetime Ranked War Hits',...exp.factions.map(f=>f.available?number(f.extensiveExperience):'Unknown')],
  ],[330,220,C-550],23,9)
  table(['Lifetime Ranked War Hits','SCATHE Members','Opponent Members'],['0','1–99','100–499','500–1,999','2,000+','Unknown'].map((label,i)=>[label,...exp.factions.map(f=>number(i<5?f.experienceBands[i]:f.unknownExperience))]),[330,220,C-550],21,8.8)
  for(const f of exp.findings.slice(0,3))paragraph(f,8.5)
  paragraph('Lifetime counters are separate from scoring in the five previous wars. Dates show when public statistics were retrieved. Missing values are unknown.',8)
  const named=exp.players.filter(p=>p.factionId===s.opponent.id&&s.opponent.members.some(m=>m.id===p.id)&&p.personal).sort((a,b)=>(b.personal!.values[RW]??-1)-(a.personal!.values[RW]??-1)||a.id-b.id).slice(0,10)
  if(named.length){next('Opponent Lifetime War Experience');table(['Player / Torn ID','Estimated Battle Stats','Lifetime Ranked War Hits','Lifetime Attack Wins','Lifetime Defensive Wins','Previous Five Wars: Hits / War Score'],named.map(p=>[`${p.name} [${p.id}]`,estimatedBs(p.estimate,p.estimateAt,s.generatedAt),v(p.personal?.values[RW]),v(p.personal?.values[AW]),v(p.personal?.values[DW]),`${number(p.historyHits)} / ${score(p.historyScore)}`]),[185,110,120,110,110,C-635],26,9);paragraph('Current opponents, ordered by lifetime Ranked War hits. '+ESTIMATE_NOTE+'',8.5)}
  if(exp.progress.available>0)for(const faction of [s.home,s.opponent]){
   next(`${faction.name} — Full-Roster Combat Statistics`)
   paragraph('Lifetime public combat statistics. Damage is in millions; time played is in hours. Previous 5 = scoring hits / war score / wars scored. A dash means unknown. * Battle-stat estimate over 30 days old. Dates show estimate updates and statistics retrieval (UTC).',8)
   const rows=exp.players.filter(p=>p.factionId===faction.id).sort((a,b)=>a.name.localeCompare(b.name)||a.id-b.id)
   table(['Player / Torn ID','Estimated Battle Stats','Ranked War Hits','Attacks Won / Lost','Defends Won / Lost','Assists','Attack Damage (m)','Time Played (h)','Streak Now / Best','Previous 5: Hits / Score / Wars','Date (UTC)'],rows.map(p=>{
    const stats=p.personal?.values,estimate=p.estimate===null?'—':shortBs(p.estimate)+(p.estimateAt&&s.generatedAt-p.estimateAt>30*86400?'*':'')+'\n'+(p.estimateAt?new Date(p.estimateAt*1000).toLocaleDateString('en-GB',{timeZone:'UTC',day:'2-digit',month:'short',year:'2-digit'}):'No date')
    return[`${p.name} [${p.id}]`,estimate,v(stats?.[RW]),`${v(stats?.[AW])} / ${v(stats?.[AL])}`,`${v(stats?.[DW])} / ${v(stats?.[DL])}`,v(stats?.['attacking.attacks.assist']),stats?.['attacking.damage.total']==null?'—':score(stats['attacking.damage.total']!/1e6,1),stats?.['other.activity.time']==null?'—':(stats['other.activity.time']!/3600).toFixed(1),`${v(stats?.['other.activity.streak.current'])} / ${v(stats?.['other.activity.streak.best'])}`,`${number(p.historyHits)} / ${score(p.historyScore)} / ${p.warsScored}`,p.personal?new Date(p.personal.retrievedAt*1000).toLocaleDateString('en-GB',{timeZone:'UTC',day:'2-digit',month:'short'})+'\n'+new Date(p.personal.retrievedAt*1000).getUTCFullYear():'—']
   }),[129,80,60,75,75,51,70,45,55,90,C-730],20,8.2)
  }
 }
 const pages=doc.getPages();for(const [i,p]of pages.entries()){page=p;text(`Generated ${utc(s.generatedAt)}`,M,H-23,7.5,false,muted);text(`${i+1} / ${pages.length}`,W-M-35,H-23,8,false,muted)}
 doc.setTitle(`${s.home.name} vs ${s.opponent.name} — Pre-War Intelligence`);doc.setAuthor('SCATHE HONJIN');doc.setSubject(`War ${s.context.warId}; immutable snapshot ${s.id}`);return doc.save()
}
export async function downloadPrewarPdf(s:PrewarSnapshot):Promise<void>{const bytes=await createPrewarPdf(s),url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.download=prewarFilename(s);a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
