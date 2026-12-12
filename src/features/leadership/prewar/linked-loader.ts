import type {HonjinRuntime} from '../../../app/runtime'
import {LeadershipDenied,LinkedOpponentChanged,privateJson} from '../client'
import type {PrewarContext,PublicWarReport} from './contract'
import {loadPrewarInput} from './loader'

function pause(ms:number,signal?:AbortSignal){
  return new Promise<void>((resolve,reject)=>{
    signal?.throwIfAborted()
    const abort=()=>{clearTimeout(timer);reject(signal?.reason)}
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve()},ms)
    signal?.addEventListener('abort',abort,{once:true})
  })
}

export function loadLinkedPrewarInput(runtime:HonjinRuntime,caller:number,signal?:AbortSignal){
  return loadPrewarInput(runtime,caller,{signal,skipHistory:true,loadHistory:async context=>{
    const result=await privateJson<{context:PrewarContext|null}>('prewar/context/refresh',{
      method:'POST',body:JSON.stringify({warId:context.warId,opponentId:context.opponent.id}),signal,
    })
    if(!result.context||result.context.warId!==context.warId||result.context.opponent.id!==context.opponent.id)
      throw new LinkedOpponentChanged('The linked Ranked War opponent changed or the war ended. Refresh intelligence for the current matchup.')
    let cache:{reports:PublicWarReport[];issues?:string[];canContinue?:boolean;retryAfterSeconds?:number}={reports:[]}
    try{
      cache=await privateJson('prewar/history',{signal})
      for(let step=0;step<6;step++){
        cache=await privateJson<typeof cache>('prewar/history/refresh',{method:'POST',body:'{}',signal})
        if(!cache.canContinue)break
        await pause(Math.max(16,cache.retryAfterSeconds??16)*1000,signal)
      }
    }catch(error){
      if(signal?.aborted||error instanceof LeadershipDenied)throw error
      cache.issues=['Server-side public war history is temporarily unavailable; cached reports retained.']
    }
    return cache
  }})
}
