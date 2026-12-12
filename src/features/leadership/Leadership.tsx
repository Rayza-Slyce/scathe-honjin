import Prewar from './prewar/Prewar'
import type {PrewarLoader,PrewarSnapshot} from './prewar/contract'
import {useCallback,useEffect,useMemo,useState} from 'react'
import {LeadershipDenied,privateJson} from './client'
import {compareMembers,money,type Member,type Sort,type WarEvent,type WarList,type WarView} from './types'
import './leadership.css'

const date=(t:number)=>new Date(t*1000).toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC'
function Stat({label,value}:{label:string;value:string|number}){return <span className="leadership-stat"><small>{label}</small><strong>{value}</strong></span>}
function MemberCard({member:m,warId,onDenied}:{member:Member;warId:number;onDenied:(error?:LeadershipDenied)=>void}) {
  const [open,setOpen]=useState(false);const [events,setEvents]=useState<WarEvent[]|null>(null);const [error,setError]=useState<string|null>(null)
  useEffect(()=>{
    if(!open)return
    const abort=new AbortController()
    void privateJson<{events:WarEvent[]}>(`wars/${warId}/members/${m.id}/events`,{signal:abort.signal}).then(r=>setEvents(r.events))
      .catch(e=>{if(abort.signal.aborted)return;if(e instanceof LeadershipDenied)onDenied(e);else setError('Event evidence is unavailable.')})
    return()=>abort.abort()
  },[open,warId,m.id,onDenied])
  return <details className="leadership-member" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><span className="leadership-member-name">{m.name}<small>{m.id}</small></span>
      <span className="leadership-card-grid">
        <Stat label="Scoring hits" value={m.ow}/><Stat label="Defensive defeats" value={m.dl}/><Stat label="Win/Loss" value={m.wl}/>
        <Stat label="Net Hits" value={(m.net_hits>=0?'+':'')+m.net_hits}/><Stat label="Net War Score · derived" value={money(m.net_score,true)}/><Stat label="Score conceded" value={money(m.conceded)}/>
      </span><span className="leadership-expand">{open?'Less detail':'Details and evidence'}</span>
    </summary>
    <div className="leadership-expanded"><div className="leadership-detail-grid">
      <Stat label="Offensive wins" value={m.ow}/><Stat label="Offensive losses" value={m.ol}/><Stat label="Defensive wins" value={m.dw}/><Stat label="Defensive defeats" value={m.dl}/>
      <Stat label="Known-attacker defeats" value={m.known_dl}/><Stat label="Anonymous war defeats" value={m.anonymous_dl}/><Stat label="Score earned" value={money(m.earned)}/><Stat label="Score conceded" value={money(m.conceded)}/>
      <Stat label="Friendly Protection given" value={m.friendly_given}/><Stat label="Friendly Protection received" value={m.friendly_received}/>
      <Stat label="Offensive assists / interruptions" value={`${m.off_assist} / ${m.off_interrupted}`}/><Stat label="Defensive assists / interruptions" value={`${m.def_assist} / ${m.def_interrupted}`}/>
      <Stat label="Offensive stalemates / escapes" value={`${m.off_stalemate} / ${m.off_escape}`}/><Stat label="Defensive stalemates / escapes" value={`${m.def_stalemate} / ${m.def_escape}`}/>
    </div><h3>Recent defensive / protection events</h3>
    {error&&<p role="status">{error}</p>}{!events&&!error&&<p>Loading evidence…</p>}
    {events?.length===0&&<p>No retained event evidence. Presence: UNKNOWN.</p>}
    {events?.map(e=><article className="leadership-event" key={e.id}>
      <strong>{e.kind==='friendly_protection'?'Friendly Protection':['Lost','Timeout'].includes(e.result)?'Defensive win':['Attacked','Hospitalized','Mugged','Arrested','Special'].includes(e.result)?'Defensive defeat':e.result}</strong><time>{date(e.ended)}</time>
      <span>Attacker: {e.attackerName??'UNKNOWN'}{e.attackerId?` [${e.attackerId}]`:''}{e.stealthed?' · Stealthed':''}</span>
      <span>Presence: {e.presence.toUpperCase()}{e.presenceObservedAt?` · observed ${date(e.presenceObservedAt)} (${e.started-e.presenceObservedAt}s before attack)`:''}</span>
    </article>)}<p className="leadership-note">Presence is an observation, not evidence that a defeat was avoidable. Hourly history is not exact attack-time presence.</p>
    </div>
  </details>
}
export default function Leadership({onBack,onDenied,prewarLoader,prewarSnapshotLoader,linkedKey='',initialSection='history'}:{onBack:()=>void;onDenied:(error?:LeadershipDenied)=>void;prewarLoader?:PrewarLoader;prewarSnapshotLoader?:()=>Promise<PrewarSnapshot|null>;linkedKey?:string;initialSection?:'live'|'history'|'prewar'}) {
  const [section,setSection]=useState(initialSection)
  const [list,setList]=useState<WarList|null>(null);const [selected,setSelected]=useState<number|null>(null)
  const currentId=section==='live'?list?.wars.find(w=>w.status==='live')?.war.id??null:selected
  const [loadedView,setView]=useState<WarView|null>(null);const view=loadedView?.war.id===currentId?loadedView:null;
  const [now,setNow]=useState(()=>Math.floor(Date.now()/1000));
  useEffect(()=>{const timer=setInterval(()=>setNow(Math.floor(Date.now()/1000)),15000);return()=>clearInterval(timer)},[]);const [error,setError]=useState<string|null>(null)
  const [search,setSearch]=useState('');const [sort,setSort]=useState<Sort>('net');const [pdfBusy,setPdfBusy]=useState(false)
  const failed=useCallback((e:unknown)=>{if(e instanceof LeadershipDenied)onDenied(e);else setError(e instanceof Error?e.message:'Leadership data unavailable.')},[onDenied])
  useEffect(()=>{
    const abort=new AbortController();let busy=false
    const load=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true
      try{const r=await privateJson<WarList>('wars',{signal:abort.signal});if(!abort.signal.aborted){setList(r);setSelected(id=>id??r.wars.find(w=>w.status==='live')?.war.id??r.wars.find(w=>w.war.end!==null)?.war.id??r.wars[0]?.war.id??null);setError(null)}}
      catch(e){if(!abort.signal.aborted)failed(e)}finally{busy=false}}
    void load();const timer=setInterval(()=>void load(),30000);return()=>{abort.abort();clearInterval(timer)}
  },[failed])
  useEffect(()=>{
    if(currentId===null)return
    const abort=new AbortController();let busy=false
    const load=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true
      try{const r=await privateJson<WarView>(`wars/${currentId}`,{signal:abort.signal});if(!abort.signal.aborted){setView(r);setError(null)}}
      catch(e){if(!abort.signal.aborted)failed(e)}finally{busy=false}}
    void load();const timer=setInterval(()=>void load(),30000);return()=>{abort.abort();clearInterval(timer)}
  },[currentId,failed])
  const members=useMemo(()=>view?.metrics?.members.filter(m=>(m.name+' '+m.id).toLowerCase().includes(search.toLowerCase())).toSorted((a,b)=>compareMembers(sort,a,b))??[],[view,search,sort])
  const download=async()=>{if(!view?.reportReady||pdfBusy)return;setPdfBusy(true)
    try{const report=await privateJson<WarView>(`wars/${view.war.id}/report`);const {downloadWarPdf}=await import('./pdf');await downloadWarPdf(report)}catch(e){failed(e)}finally{setPdfBusy(false)}}
  const age=view?.lastCollectedAt?Math.max(0,now-view.lastCollectedAt):null
  return <section className="leadership" aria-label="Leadership war analytics">
    <header className="leadership-heading"><button type="button" onClick={onBack}>← WAR</button><div><small>SCATHE · PRIVATE</small><h1>LEADERSHIP</h1></div></header>
    <nav className="leadership-sections" aria-label="Leadership sections">{(['live','history','prewar'] as const).map(id=><button key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>{id==='live'?'Live War':id==='history'?'War History':'Pre-War Intelligence'}</button>)}</nav>
    {section==='prewar'?<Prewar key={linkedKey} loadInput={prewarLoader} loadSnapshot={prewarSnapshotLoader} linkedKey={linkedKey} onDenied={onDenied}/>:section==='live'&&!list?.wars.some(w=>w.status==='live')?<p>No active collected war. War History and Pre-War Intelligence remain available.</p>:<>
    {error&&<p className="leadership-warning" role="status">{error}</p>}
    {section==='history'&&<label className="leadership-history">War history<select aria-label="War history" value={selected??''} onChange={e=>setSelected(Number(e.target.value))}>
      {!list?.wars.length&&<option value="">No collected wars</option>}{list?.wars.map(w=><option key={w.war.id} value={w.war.id}>{w.war.away.name} · {date(w.war.start)} · {w.status}</option>)}
    </select></label>}
    {!list&&<p>Checking private war history…</p>}{list&&!list.wars.length&&<p>No war records are available yet.</p>}
    {list?.collector?.status&&<p className="leadership-note">Collector: {list.collector.status}</p>}
    {view&&<>
      <section className="leadership-scoreboard"><h2>{view.war.home.name} <span>vs</span> {view.war.away.name}</h2>
        <p className="leadership-score"><strong>{view.war.home.official_score??'—'}</strong><span>Official score</span><strong>{view.war.away.official_score??'—'}</strong></p>
        <p><strong>{view.status==='reconciled'?'FINAL · RECONCILED':view.status==='live'?'LIVE · PROVISIONAL':view.status.toUpperCase()}</strong></p>
        <p className="leadership-note">{date(view.war.start)}{view.war.end?' — '+date(view.war.end):''}</p>
        <p className="leadership-note">{age===null?'No attack collection yet':`Last successful collection ${age<60?age+'s':Math.floor(age/60)+'m'} ago`}{age!==null&&age>180&&view.status!=='reconciled'?' · STALE':''}</p>
        {view.message&&<p className="leadership-warning">{view.message}</p>}
        {view.metrics&&<div className="leadership-card-grid"><Stat label="Scoring hits" value={view.metrics.totals.ow}/><Stat label="Defensive defeats" value={view.metrics.totals.dl}/><Stat label="Win/Loss" value={view.metrics.totals.wl}/><Stat label="Net Hits" value={(view.metrics.totals.net_hits>=0?'+':'')+view.metrics.totals.net_hits}/><Stat label="Net War Score · derived" value={money(view.metrics.totals.net_score,true)}/><Stat label="Anonymous war defeats" value={view.metrics.totals.anonymous_dl}/></div>}
      </section>
      <div className="leadership-report"><button type="button" onClick={()=>void download()} disabled={!view.reportReady||pdfBusy}>{pdfBusy?'Preparing PDF…':'Download final leaderboard PDF'}</button>
        {!view.reportReady&&<small>Available after complete official reconciliation.</small>}</div>
      {!!view.metrics?.differences.length&&<p className="leadership-warning">Official reconciliation has {view.metrics.differences.length} differences. Figures remain provisional; final download is locked.</p>}
      <div className="leadership-controls"><label>Find member<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name or Torn ID"/></label><label>Sort by<select value={sort} onChange={e=>setSort(e.target.value as Sort)}>
        <option value="net">Net War Score · derived</option><option value="defeats">Defensive defeats</option><option value="ratio">Win/Loss ratio</option><option value="hits">Scoring hits</option><option value="net-hits">Net Hits</option><option value="conceded">Score conceded</option><option value="name">Name</option>
      </select></label></div>
      <p className="leadership-note">{members.length} members · Friendly Protection is separate from enemy defeats. Known and anonymous defeats are included without judging avoidability.</p>
      <div className="leadership-members">{members.map(m=><MemberCard key={`${view.war.id}:${m.id}`} member={m} warId={view.war.id} onDenied={onDenied}/>)}</div>
      {!view.metrics&&<p>Attack coverage is still being collected. No performance figures have been fabricated.</p>}
    </>}
    </>}
  </section>
}
