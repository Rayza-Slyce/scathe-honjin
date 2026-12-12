import {act,cleanup,renderHook} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {useLeadership} from '../features/leadership/useLeadership'
import {LeadershipDenied} from '../features/leadership/client'

const playerId=3187314
const auth=()=>new Response(JSON.stringify({playerId,expiresAt:Math.floor(Date.now()/1000)+900}))
const settle=async(ms=200)=>{await act(async()=>{await vi.advanceTimersByTimeAsync(ms)})}
beforeEach(()=>vi.useFakeTimers())
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks()})

describe('Leadership access recovery',()=>{
  it('retains a verified entry during temporary session failures without bootstrapping another Torn check',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(auth()).mockResolvedValue(new Response('{}',{status:503}))
    vi.stubGlobal('fetch',fetcher)
    const key=vi.fn(()=> 'synthetic-test-key'),{result}=renderHook(()=>useLeadership(playerId,key))
    await settle();expect(result.current.verified).toBe(true)
    act(()=>window.dispatchEvent(new Event('focus')));await settle()
    expect(result.current.verified).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(2);expect(key).not.toHaveBeenCalled()
  })
  it('recovers a failed startup automatically and does not treat a 503 as an expired session',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(new Response('{}',{status:503})).mockImplementation(async()=>auth())
    vi.stubGlobal('fetch',fetcher)
    const key=vi.fn(()=> 'synthetic-test-key'),{result}=renderHook(()=>useLeadership(playerId,key))
    await settle();expect(result.current.verified).toBe(false);expect(fetcher).toHaveBeenCalledTimes(1)
    await settle(30_000);expect(result.current.verified).toBe(true);expect(key).not.toHaveBeenCalled()
  })
  it('rechecks on PWA visibility resume and coalesces focus and visibility events',async()=>{
    const fetcher=vi.fn(async()=>auth());vi.stubGlobal('fetch',fetcher)
    const key=()=> 'synthetic-test-key'
    renderHook(()=>useLeadership(playerId,key));await settle();fetcher.mockClear()
    act(()=>document.dispatchEvent(new Event('visibilitychange')));await settle()
    expect(fetcher).toHaveBeenCalledTimes(1);fetcher.mockClear()
    act(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'))});await settle()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('renews an expired cookie without hiding the entry and bootstraps ownership only after a real 401',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({playerId,expiresAt:Math.floor(Date.now()/1000)+2})))
      .mockResolvedValueOnce(new Response('{}',{status:401})).mockResolvedValueOnce(new Response('{"candidate":true}')).mockImplementation(async()=>auth())
    vi.stubGlobal('fetch',fetcher);const key=vi.fn(()=> 'synthetic-test-key')
    const {result}=renderHook(()=>useLeadership(playerId,key));await settle();await settle(2100)
    expect(result.current.verified).toBe(true);expect(key).toHaveBeenCalledTimes(1)
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
  it('removes access on a definitive denial and does not retry an ordinary member hint',async()=>{
    const fetcher=vi.fn(async()=>auth());vi.stubGlobal('fetch',fetcher)
    const key=vi.fn(()=> 'synthetic-test-key'),{result}=renderHook(()=>useLeadership(playerId,key));await settle()
    act(()=>result.current.deny(new LeadershipDenied('revoked',403)));expect(result.current.verified).toBe(false)
    await settle(31_000);expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('ignores an older identity response and cancels outstanding work on logout',async()=>{
    let complete!:(r:Response)=>void
    const fetcher=vi.fn().mockImplementationOnce(()=>new Promise<Response>(r=>{complete=r})).mockResolvedValue(new Response(JSON.stringify({playerId:99,expiresAt:Math.floor(Date.now()/1000)+900})))
    vi.stubGlobal('fetch',fetcher);const key=()=> 'synthetic-test-key'
    const {result,rerender}=renderHook(({id})=>useLeadership(id,key),{initialProps:{id:playerId}})
    await settle();rerender({id:99});await settle();expect(result.current.verified).toBe(true)
    await act(async()=>{complete(auth())});expect(result.current.verified).toBe(true)
    act(()=>result.current.logout());expect(result.current.verified).toBe(false)
    await settle(901_000);expect(result.current.verified).toBe(false)
  })
  it('deduplicates verification while in flight and recovers only when foregrounded',async()=>{
    let complete!:(r:Response)=>void
    const fetcher=vi.fn().mockImplementationOnce(()=>new Promise<Response>(r=>{complete=r})).mockImplementation(async()=>auth())
    vi.stubGlobal('fetch',fetcher);const key=()=> 'synthetic-test-key';renderHook(()=>useLeadership(playerId,key));await settle()
    act(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'))});await settle()
    expect(fetcher).toHaveBeenCalledTimes(1);await act(async()=>{complete(auth())})
    vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden')
    act(()=>document.dispatchEvent(new Event('visibilitychange')));await settle();expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
