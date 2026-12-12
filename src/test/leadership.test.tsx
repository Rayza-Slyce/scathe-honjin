import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,render,screen,waitFor,fireEvent} from '@testing-library/react'
import AppShell from '../features/shell/AppShell'
import Leadership from '../features/leadership/Leadership'
import {useLeadership} from '../features/leadership/useLeadership'
import {compareMembers,type Member} from '../features/leadership/types'
import facade from '../worker'
const member={id:1,name:'Synthetic member',ow:4,ol:1,dw:1,dl:2,wins:5,losses:3,wl:'1.67',net_hits:2,earned:'10.25',conceded:'2',net_score:'8.25',known_dl:1,anonymous_dl:1,friendly_given:1,friendly_received:2,off_assist:0,off_interrupted:0,off_stalemate:0,off_escape:0,def_assist:0,def_interrupted:0,def_stalemate:0,def_escape:0} satisfies Member
const war={id:17,start:1000,end:2000,winner_id:48572,home:{id:48572,name:'Home',official_score:10},away:{id:9,name:'Away',official_score:2}}
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks()})
describe('leadership interface',()=>{
 it('shows private history, sortable cards and genuine unknown presence evidence',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(input:string)=>new Response(JSON.stringify(input.endsWith('/events')?{events:[{id:5,started:1100,ended:1110,kind:'war_defense_anonymous',result:'Hospitalized',attackerId:null,attackerName:null,stealthed:true,presence:'UNKNOWN',presenceObservedAt:null}]}:input.endsWith('/wars')?{wars:[{war,status:'reconciled'}],collector:{status:'Available'}}:{war,status:'reconciled',reportReady:true,lastCollectedAt:2000,metrics:{members:[member],totals:member,differences:[]}}))))
  render(<Leadership onBack={()=>{}} onDenied={()=>{}}/>);
  await screen.findByText('Synthetic member');expect(screen.getByText('FINAL · RECONCILED')).toBeInTheDocument()
  const card=screen.getByText('Synthetic member').closest('details')!;fireEvent.click(card.querySelector('summary')!)
  await screen.findByText('Presence: UNKNOWN');expect(screen.getByText(/Attacker: UNKNOWN/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Find member'),{target:{value:'missing'}});expect(screen.queryByText('Synthetic member')).not.toBeInTheDocument()
 })
 it('never sends an ordinary member key when server candidate discovery denies',async()=>{
  const key=vi.fn(()=> 'synthetic-secret');const fetcher=vi.fn(async(input:string)=>new Response(JSON.stringify(input.endsWith('/candidate')?{candidate:false}:{error:'denied'}),{status:input.endsWith('/candidate')?200:401}));vi.stubGlobal('fetch',fetcher)
  function Viewer(){const {verified}=useLeadership(88,key);return <span>{verified?'LEADERSHIP':'ordinary'}</span>}
  render(<Viewer/>);await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));expect(key).not.toHaveBeenCalled();expect(screen.queryByText('LEADERSHIP')).not.toBeInTheDocument()
 })
 it('sorts by unrounded ratios and exact decimals with unbeaten and no-record edges',()=>{
  const a={...member,id:1,wins:1001,losses:1000},b={...member,id:2,wins:1002,losses:1000}
  expect(compareMembers('ratio',a,b)).toBeGreaterThan(0)
  expect(compareMembers('ratio',{...a,losses:0},b)).toBeLessThan(0)
  expect(compareMembers('ratio',{...a,wins:0,losses:0},b)).toBeGreaterThan(0)
  expect(compareMembers('net',{...a,net_score:'1.00000001'},{...b,net_score:'1.00000002'})).toBeGreaterThan(0)
 })
})
describe('same-origin service facade',()=>{
 it('keeps internal collector and arbitrary paths inaccessible and forwards no credential URL',async()=>{
  const service={fetch:vi.fn(async(request:Request)=>new Response(JSON.stringify({path:new URL(request.url).pathname}),{headers:{'Cache-Control':'public'}}))},assets={fetch:vi.fn(async()=>new Response('asset'))}
  const env={ASSETS:assets,LEADERSHIP:service}
  expect((await facade.fetch(new Request('https://app.test/api/leadership/internal/collect'),env)).status).toBe(404)
  expect(service.fetch).not.toHaveBeenCalled()
  const response=await facade.fetch(new Request('https://app.test/api/leadership/wars?key=not-forwarded',{headers:{Cookie:'session=synthetic'}}),env)
  const forwarded=service.fetch.mock.calls[0]?.[0] as unknown as Request
  expect(forwarded.url).toBe('https://leadership.internal/api/leadership/wars');expect(forwarded.redirect).toBe('manual');expect(response.headers.get('Cache-Control')).toContain('no-store');expect(assets.fetch).not.toHaveBeenCalled()
 })
})


describe('WAR entry navigation',()=>{
 it('shows the verified shield on WAR, keeps five tabs, and hides it on TEAM',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({playerId:3187314,expiresAt:Math.floor(Date.now()/1000)+900}))))
  render(<AppShell connection={{user:{id:3187314,name:'Synthetic leader',faction:{id:48572,name:'SCATHE'},battleStatsTotal:1},ffscouter:{status:'registered'}}} onDisconnect={()=>{}} leadershipKey={()=>'synthetic'}/>);
  await screen.findByRole('button',{name:'LEADERSHIP'},{timeout:5000});const navigation=screen.getByRole('navigation',{name:'Primary'});expect(navigation.querySelectorAll('button')).toHaveLength(5)
  fireEvent.click(screen.getByRole('button',{name:'TEAM'}));expect(screen.queryByRole('button',{name:'LEADERSHIP'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'WAR'}));expect(screen.getByRole('button',{name:'LEADERSHIP'})).toBeInTheDocument()
 })
})
