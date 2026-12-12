export class LeadershipDenied extends Error {
  readonly status:number
  constructor(message:string,status=401){super(message);this.status=status}
}
export class LeadershipUnavailable extends Error {
  readonly retryAfterSeconds:number
  constructor(message='Leadership is temporarily unavailable. Retrying shortly.',retryAfterSeconds=30){super(message);this.retryAfterSeconds=retryAfterSeconds}
}
export class LinkedOpponentChanged extends Error {}
export async function privateJson<T>(path:string,options:RequestInit={}):Promise<T> {
  // History slices already pace up to three official calls; do not time out
  // their normal bounded execution and accidentally duplicate that work.
  const timeout=AbortSignal.timeout(path==='prewar/history/refresh'?90_000:20_000)
  const signal=options.signal?AbortSignal.any([options.signal,timeout]):timeout
  let response:Response
  try{response=await fetch('/api/leadership/'+path,{...options,signal,credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}})}
  catch(error){if(options.signal?.aborted)throw error;throw new LeadershipUnavailable()}
  if(response.status===401||response.status===403)throw new LeadershipDenied('Leadership access must be verified again.',response.status)
  if([408,429,502,503,504].includes(response.status)){
    const retry=Number(response.headers.get('Retry-After'))
    const data=await response.json().catch(()=>null)
    throw new LeadershipUnavailable(data?.code==='CONTEXT_UNAVAILABLE'?'Linked war context is temporarily unavailable. Retrying context recovery shortly.':undefined,Number.isFinite(retry)?Math.max(30,Math.min(300,retry)):30)
  }
  if([409,410].includes(response.status)){
    const data=await response.json().catch(()=>null),message=typeof data?.error==='string'?data.error:'Intelligence temporarily unavailable.'
    if(data?.code==='MATCHUP_CHANGED')throw new LinkedOpponentChanged(message)
    throw new Error(message)
  }
  if(!response.ok)throw new Error(response.status===503?'Leadership is waiting for shared collection capacity. Try again shortly.':'Leadership data is temporarily unavailable.')
  return response.json().catch(()=>{throw new LeadershipUnavailable()}) as Promise<T>
}
export async function closeLeadership():Promise<void> {
  try{await privateJson('logout',{method:'POST',body:'{}'})}catch{/* Server expiry still bounds an unreachable logout. */}
}
