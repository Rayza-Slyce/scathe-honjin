import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import Prewar from '../features/leadership/prewar/Prewar'
import {LeadershipUnavailable,LinkedOpponentChanged,privateJson} from '../features/leadership/client'
import {loadLinkedPrewarInput} from '../features/leadership/prewar/linked-loader'
import {loadPrewarInput} from '../features/leadership/prewar/loader'
import type {HonjinRuntime} from '../app/runtime'
import type {PrewarInput} from '../features/leadership/prewar/contract'
import facade from '../worker'

const context={warId:17,own:{id:48572,name:'SCATHE'},opponent:{id:51229,name:'The Fallen Oath'},start:Date.UTC(2026,11,12,21)/1000,status:'scheduled' as const,observedAt:Math.floor(Date.now()/1000)}
const input:PrewarInput={context,rosters:[]}
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status})
function runtime(){return {loadCurrentWar:vi.fn(async()=>({warId:context.warId,ownFaction:context.own,enemyFaction:context.opponent,startsAt:context.start,status:context.status,observedAt:Math.floor(Date.now()/1000)})),loadFactionRoster:vi.fn(async(id:number)=>({factionId:id,observedAt:Math.floor(Date.now()/1000),members:[]})),loadBattleIntel:vi.fn(async()=>({intel:[],observedAt:Math.floor(Date.now()/1000)}))} as unknown as HonjinRuntime}
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks()})

describe('private Pre-War context orchestration',()=>{
 it('recovers context before history and reuses existing browser roster/BSS loaders',async()=>{
  const calls:string[]=[],r=runtime()
  const fetcher=vi.fn(async(path:string,options?:RequestInit)=>{
    calls.push(path)
    if(path.endsWith('/context/refresh'))expect(JSON.parse(options!.body as string)).toEqual({warId:17,opponentId:51229})
    return json(path.endsWith('/context/refresh')?{context}:{reports:[],canContinue:false})
  })
  vi.stubGlobal('fetch',fetcher)
  const result=await loadLinkedPrewarInput(r,101)
  expect(calls.map(p=>p.split('/').slice(-2).join('/'))).toEqual(['context/refresh','prewar/history','history/refresh'])
  expect(result?.context).toMatchObject({warId:17,opponent:{id:51229},status:'scheduled'})
  expect(r.loadCurrentWar).toHaveBeenCalledTimes(1);expect(r.loadFactionRoster).toHaveBeenCalledTimes(2);expect(r.loadBattleIntel).toHaveBeenCalledTimes(1)
 })
 it('does not fetch rosters or submit reports when backend context is unavailable',async()=>{
  const r=runtime();vi.stubGlobal('fetch',vi.fn(async()=>json({code:'CONTEXT_UNAVAILABLE'},503)))
  await expect(loadLinkedPrewarInput(r,101)).rejects.toBeInstanceOf(LeadershipUnavailable)
  expect(r.loadFactionRoster).not.toHaveBeenCalled();expect(r.loadBattleIntel).not.toHaveBeenCalled()
 })
 it('fails closed for a genuinely different war or opponent before gathering intelligence',async()=>{
  const r=runtime();vi.stubGlobal('fetch',vi.fn(async()=>json({context:{...context,opponent:{id:99,name:'Different'}}})))
  await expect(loadLinkedPrewarInput(r,101)).rejects.toBeInstanceOf(LinkedOpponentChanged)
  expect(r.loadFactionRoster).not.toHaveBeenCalled()
 })
 it('retains optional history failure without blocking a corroborated matchup',async()=>{
  const r=runtime();vi.stubGlobal('fetch',vi.fn(async(path:string)=>path.endsWith('/context/refresh')?json({context}):json({},503)))
  const result=await loadLinkedPrewarInput(r,101)
  expect(result?.historyIssues).toEqual([expect.stringContaining('temporarily unavailable')]);expect(r.loadBattleIntel).toHaveBeenCalledTimes(1)
 })
 it('revalidates after a long queued refresh, including a war that has ended',async()=>{
  const r=runtime();vi.spyOn(Date,'now').mockReturnValue(context.observedAt*1000)
  const initial=await r.loadCurrentWar(48572)
  vi.mocked(r.loadCurrentWar).mockResolvedValueOnce(initial).mockResolvedValueOnce({...initial!,status:'ended'})
  await expect(loadPrewarInput(r,101,{skipHistory:true,loadHistory:async()=>{vi.mocked(Date.now).mockReturnValue((context.observedAt+121)*1000);return {reports:[]}}})).rejects.toBeInstanceOf(LinkedOpponentChanged)
 })
 it('forwards cancellation through context recovery and never starts roster work afterwards',async()=>{
  const r=runtime(),controller=new AbortController()
  vi.stubGlobal('fetch',vi.fn(async()=>{controller.abort();return json({context})}))
  await expect(loadLinkedPrewarInput(r,101,controller.signal)).rejects.toBeDefined()
  expect(r.loadFactionRoster).not.toHaveBeenCalled()
 })
 it('keeps explicit context changes distinct from temporary failures in transport',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>json({code:'MATCHUP_CHANGED',error:'Opponent changed'},409)))
  await expect(privateJson('prewar/compare')).rejects.toBeInstanceOf(LinkedOpponentChanged)
 })
 it('exposes only the explicit private repair route through the existing service facade',async()=>{
  const service={fetch:vi.fn(async()=>json({context}))},assets={fetch:vi.fn()}
  const response=await facade.fetch(new Request('https://app.test/api/leadership/prewar/context/refresh',{method:'POST',headers:{Origin:'https://app.test','Content-Type':'application/json',Cookie:'synthetic-session'},body:JSON.stringify({warId:17,opponentId:51229})}),{ASSETS:assets,LEADERSHIP:service})
  expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toContain('no-store');expect(service.fetch).toHaveBeenCalledTimes(1);expect(assets.fetch).not.toHaveBeenCalled()
  expect((await facade.fetch(new Request('https://app.test/api/leadership/prewar/context/internal'),{ASSETS:assets,LEADERSHIP:service})).status).toBe(404)
 })
})

describe('Pre-War workspace recovery',()=>{
 beforeEach(()=>vi.useFakeTimers())
 const settle=async(ms=200)=>{await act(async()=>{await vi.advanceTimersByTimeAsync(ms)})}
 it('automatically retries a transient failure without telling the user to leave the workspace',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>json({})))
  const load=vi.fn().mockRejectedValueOnce(new LeadershipUnavailable()).mockResolvedValueOnce(null)
  render(<Prewar loadInput={load} linkedKey="17:51229" onDenied={()=>{}}/>);await settle()
  expect(screen.getByText(/temporarily unavailable/)).toBeInTheDocument();expect(screen.queryByText(/opponent changed/i)).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Refresh Intelligence'})).toBeEnabled()
  await settle(30_000);expect(load).toHaveBeenCalledTimes(2);expect(screen.getByText('No current linked opponent')).toBeInTheDocument()
 })
 it('bounds automatic retries and resumes recovery on visibility without duplicate focus requests',async()=>{
  const fetcher=vi.fn(async()=>json({},503));vi.stubGlobal('fetch',fetcher)
  render(<Prewar loadInput={async()=>null} linkedKey="17:51229" onDenied={()=>{}}/>);await settle()
  await settle(30_000);await settle(30_000);await settle(30_000);expect(fetcher).toHaveBeenCalledTimes(3)
  act(()=>{document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'))});await settle();expect(fetcher).toHaveBeenCalledTimes(4)
 })
 it('aborts obsolete generation and deduplicates repeated refresh clicks',async()=>{
  const fetcher=vi.fn(async()=>json({}));vi.stubGlobal('fetch',fetcher)
  let complete!:(value:PrewarInput)=>void,signal:AbortSignal|undefined
  const load=vi.fn((s?:AbortSignal)=>{signal=s;return new Promise<PrewarInput>(r=>{complete=r})})
  const {unmount}=render(<Prewar loadInput={load} linkedKey="17:51229" onDenied={()=>{}}/>);await settle()
  fireEvent.click(screen.getByRole('button',{name:'Gathering intelligence…'}));expect(load).toHaveBeenCalledTimes(1)
  unmount();expect(signal?.aborted).toBe(true);await act(async()=>{complete(input)})
  expect(fetcher).toHaveBeenCalledTimes(1)
 })
})
