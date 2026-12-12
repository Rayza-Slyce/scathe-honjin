import KeyFighters from './KeyFighters'
import{EASY_TARGETS_TITLE,EASY_TARGETS_NOTE,easyTargets}from'./fighters'
import {useCallback,useEffect,useRef,useState} from 'react'
import {privateJson,LeadershipDenied,LeadershipUnavailable} from '../client'
import {shortBs,type PrewarLoader,type PrewarSnapshot,type FactionComparison} from './contract'
import History from './History'
import{MATCHUP_LEGEND,estimatedBs,ESTIMATE_NOTE}from './presentation'
import Activity from './Activity'
import Experience from './Experience'
import './prewar.css'
const date=(n:number|null)=>n?new Date(n*1000).toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC':'Unknown'
function FactionCard({faction:f,generatedAt}:{faction:FactionComparison;generatedAt:number}) {
 const s=f.summary
 return <article className="prewar-faction"><h3>{f.name} <small>[{f.id}]</small></h3><strong className="prewar-number">{s.estimated}<small> / {s.roster||'unknown'} estimates</small></strong><p>{Math.round(s.knownCoverage*100)}% covered · {s.unknown} unknown</p><p>Median estimated battle stats <b>{shortBs(s.median)}</b></p><p>Middle 50% <b>{shortBs(s.q1)} – {shortBs(s.q3)}</b></p><p>Top 5 combined <b>{shortBs(s.top5)}</b></p><p>Top 10 combined <b>{shortBs(s.top10)}</b></p><details><summary>Roster and estimate dates</summary><p>Roster observed {date(f.observedAt)}</p>{f.members.map(m=><p key={m.id}>{m.name}: {estimatedBs(m.estimate,m.estimateAt,generatedAt)} · {date(m.estimateAt)}</p>)}</details></article>
}
export default function Prewar({loadInput,loadSnapshot,onDenied,linkedKey}:{loadInput?:PrewarLoader;loadSnapshot?:()=>Promise<PrewarSnapshot|null>;onDenied:(error?:LeadershipDenied)=>void;linkedKey:string}) {
 const [snapshot,setSnapshot]=useState<PrewarSnapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[empty,setEmpty]=useState(false)
 const [showAll,setShowAll]=useState(false),[filter,setFilter]=useState<'all'|'recent'|'gaps'>('all'),[search,setSearch]=useState(''),[pdfBusy,setPdfBusy]=useState(false),[cooldown,setCooldown]=useState(false)
 const active=useRef<AbortController|null>(null),retries=useRef(0)
 const [recovery,setRecovery]=useState<{delay:number}|null>(null)
 const refresh=useCallback(async(parentSignal?:AbortSignal,automatic=false)=>{
  if(parentSignal?.aborted||active.current&&!active.current.signal.aborted)return
  if(!loadInput&&!loadSnapshot){setEmpty(true);return}
  const controller=new AbortController(),signal=parentSignal?AbortSignal.any([parentSignal,controller.signal]):controller.signal
  active.current=controller
  if(!automatic)retries.current=0
  setRecovery(null);setBusy(true);setError(null)
  try{
   await privateJson('session',{signal});let result:PrewarSnapshot|null
   if(loadSnapshot)result=await loadSnapshot()
   else{const input=await loadInput!(signal);if(signal.aborted)return;if(!input){setSnapshot(null);setEmpty(true);return}result=await privateJson<PrewarSnapshot>('prewar/compare',{method:'POST',body:JSON.stringify(input),signal})}
   if(!signal.aborted){setSnapshot(result);setEmpty(!result);setCooldown(true)}
  }catch(e){
   if(!signal.aborted){
    if(e instanceof LeadershipDenied){onDenied(e);if(e.status===401){setError('Leadership verification is being renewed. Retrying shortly.');setRecovery({delay:30})}}
    else {setError(e instanceof Error?e.message:'Intelligence refresh failed.');if(e instanceof LeadershipUnavailable)setRecovery({delay:e.retryAfterSeconds})}
   }
  }finally{if(active.current===controller)active.current=null;if(!signal.aborted)setBusy(false)}
 },[loadInput,loadSnapshot,onDenied])
 useEffect(()=>{const abort=new AbortController(),initial=setTimeout(()=>void refresh(abort.signal),0);return()=>{clearTimeout(initial);abort.abort();active.current?.abort()}},[refresh])
 useEffect(()=>{
  if(recovery===null)return
  const timer=retries.current<2?setTimeout(()=>{if(document.visibilityState==='visible'){retries.current++;void refresh(undefined,true)}},recovery.delay*1000):undefined
  let resume:ReturnType<typeof setTimeout>|undefined
  const recover=()=>{if(document.visibilityState==='visible'){clearTimeout(resume);resume=setTimeout(()=>{retries.current=0;void refresh(undefined,true)},100)}}
  window.addEventListener('focus',recover);window.addEventListener('online',recover);document.addEventListener('visibilitychange',recover)
  return()=>{clearTimeout(timer);clearTimeout(resume);window.removeEventListener('focus',recover);window.removeEventListener('online',recover);document.removeEventListener('visibilitychange',recover)}
 },[recovery,refresh])
 useEffect(()=>{if(!cooldown)return;const timer=setTimeout(()=>setCooldown(false),60000);return()=>clearTimeout(timer)},[cooldown])
 const visible=snapshot&&`${snapshot.context.warId}:${snapshot.opponent.id}`===linkedKey?snapshot:null
 useEffect(()=>{
  if(!visible?.experience?.progress.pending||visible.context.status!=='scheduled')return
  const abort=new AbortController(),timer=setTimeout(()=>{void privateJson<PrewarSnapshot>('prewar/personal/refresh',{method:'POST',body:JSON.stringify({snapshotId:visible.id}),signal:abort.signal}).then(next=>{if(!abort.signal.aborted&&`${next.context.warId}:${next.opponent.id}`===linkedKey)setSnapshot(next)}).catch(e=>{if(!abort.signal.aborted&&e instanceof LeadershipDenied)onDenied(e)})},60000)
  return()=>{clearTimeout(timer);abort.abort()}
 },[visible,linkedKey,onDenied])
 const download=async()=>{if(!visible)return;setPdfBusy(true);try{const exact=await privateJson<PrewarSnapshot>(`prewar/snapshots/${visible.id}/report`);if(exact.id!==visible.id)throw new Error('Snapshot changed; refresh before downloading.');const {downloadPrewarPdf}=await import('./pdf');await downloadPrewarPdf(exact)}catch(e){if(e instanceof LeadershipDenied)onDenied(e);else setError(e instanceof Error?e.message:'Report unavailable.')}finally{setPdfBusy(false)}}
 const candidates=visible?.opponent.members.filter(m=>(m.name+' '+m.id).toLowerCase().includes(search.toLowerCase())&&(filter==='all'||(filter==='recent'?m.freshness==='recent':m.freshness!=='recent'))).toSorted((a,b)=>(b.estimate??-1)-(a.estimate??-1))??[]
 const featured=visible?easyTargets(visible):[]
 const shown=showAll||search||filter!=='all'?candidates:featured
 return <section className="prewar" aria-label="Pre-War Intelligence">
  <div className="prewar-title"><div><small>LEADERSHIP / PLANNING</small><h2>Pre-War Intelligence</h2></div><span className="prewar-pill">ESTIMATED BATTLE STATS · OFFICIAL RESULTS</span></div>
  <div className="prewar-actions"><button onClick={()=>void refresh()} disabled={busy||cooldown}>{busy?'Gathering intelligence…':cooldown?'Refresh available in one minute':'Refresh Intelligence'}</button><button onClick={()=>void download()} disabled={!visible||busy||pdfBusy}>{pdfBusy?'Preparing PDF…':'Download PDF'}</button></div>
  {busy&&<p role="status">Checking linked context and available public evidence…</p>}{error&&<p className="leadership-warning" role="status">{error} {visible?'Previous snapshot retained with original timestamps.':''}</p>}
  {!busy&&!error&&!visible&&(empty||!linkedKey)&&<div className="prewar-empty"><h3>No current linked opponent</h3><p>Refresh Intelligence to resolve the current match. A completed war is never substituted.</p></div>}
  {!busy&&snapshot&&!visible&&linkedKey&&<p className="leadership-warning">The linked opponent changed. Refresh intelligence to create a matching snapshot.</p>}
  {visible&&<>
   {visible.notices.filter(n=>n.startsWith('FFScouter was unavailable')).map(n=><p className="leadership-warning" key={n}>{n}</p>)}
   {visible.demo&&<p className="prewar-demo">SYNTHETIC TEST DATA · {visible.demo}</p>}
   <header className="prewar-match"><small>MATCHUP OVERVIEW · RANKED WAR #{visible.context.warId} · {visible.context.status.toUpperCase()}</small><h2>{visible.home.name} <span>vs</span> {visible.opponent.name}</h2><p>Start {date(visible.context.start)}</p><p>Generated {date(visible.generatedAt)} · war details observed {date(visible.context.observedAt)}</p><p>Public battle-stat estimates retrieved {date(visible.bssObservedAt)}</p><p className="prewar-verdict">{visible.comparable?'Known estimates cover both factions well.':'Known estimates are compared below.'}</p></header>
   <div className="prewar-factions"><FactionCard faction={visible.home} generatedAt={visible.generatedAt}/><FactionCard faction={visible.opponent} generatedAt={visible.generatedAt}/></div>
   <section className="prewar-section"><h3>Battle Strength</h3><p>Members by estimated battle stats.</p>{visible.rules.bandLabels.map((label,i)=><div className="prewar-tier" key={label}><b>{label}</b><span>SCATHE <strong>{visible.home.summary.bands[i]}</strong></span><span>Opponent <strong>{visible.opponent.summary.bands[i]}</strong></span></div>)}</section>
   <KeyFighters snapshot={visible}/>
   <section className="prewar-section"><h3>{EASY_TARGETS_TITLE}</h3><p>{EASY_TARGETS_NOTE}</p><details><summary>How to read these comparisons</summary><p>{visible.rules?.matchupLegend??visible.rules?.legend??MATCHUP_LEGEND}</p></details><div className="prewar-controls"><label>Find opponent<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name or Torn ID"/></label><label>Evidence<select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">All members</option><option value="recent">Recent estimates</option><option value="gaps">Missing / older / undated</option></select></label></div><p>{shown.length} of {candidates.length} members</p><button onClick={()=>setShowAll(v=>!v)}>{showAll?'Show selected opponents':'Show full opponent roster'}</button><div className="prewar-candidates">{shown.map(m=><details key={m.id}><summary><b>{m.name}</b><span>{estimatedBs(m.estimate,m.estimateAt,visible.generatedAt)}</span><small>{m.id}</small></summary><p>Estimated battle stats updated {date(m.estimateAt)}</p>{m.estimate!==null?<p>SCATHE Stronger: {m.homeHigher} · Similar Estimated Strength: {m.homeComparable} · Opponent Stronger: {m.homeExposed}</p>:<p>No battle-stat estimate available.</p>}</details>)}</div></section>
   <p className="leadership-note">{ESTIMATE_NOTE} Battle stats are estimates, not guaranteed attack outcomes.</p>
   <History snapshot={visible}/><Experience snapshot={visible}/><Activity snapshot={visible}/>
   <section className="prewar-section"><h3>Key Findings</h3><ul>{visible.findings.map(f=><li key={f}>{f}</li>)}</ul></section>
   <details className="prewar-section"><summary>Evidence dates and definitions</summary><p>{visible.rules.legend}</p>{visible.notices.map(n=><p key={n}>{n}</p>)}{visible.sources.map(s=><p key={s}>{s}</p>)}<p>Snapshot {visible.id} · expires {date(visible.expiresAt)}</p></details>
  </>}
 </section>
}
