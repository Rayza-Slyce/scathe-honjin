import {useCallback,useEffect,useRef,useState} from 'react'
import {closeLeadership,LeadershipDenied,privateJson} from './client'

export function useLeadership(playerId:number,getKey:(()=>string)|undefined) {
  // Presentation only. Every private request still requires the backend session,
  // enabled allowlist entry and its normal expiry/revocation checks.
  const [verifiedId,setVerifiedId]=useState<number|null>(null)
  const [message,setMessage]=useState<string|null>(null)
  const cancel=useRef<AbortController|null>(null)
  const expiry=useRef<ReturnType<typeof setTimeout>|null>(null)
  const verify=useCallback(async function check(){
    if(!getKey||document.visibilityState==='hidden'||(cancel.current&&!cancel.current.signal.aborted))return
    const abort=new AbortController();cancel.current=abort
    try {
      let auth:{playerId:number;expiresAt:number}|null=null
      try{auth=await privateJson('session',{signal:abort.signal})}
      catch(error){
        // Only a real missing/expired session may bootstrap Torn ownership.
        // A network failure or reserved collector budget is not a denial.
        if(!(error instanceof LeadershipDenied)||error.status!==401)throw error
      }
      if(abort.signal.aborted)return
      if(auth&&auth.playerId!==playerId){await closeLeadership();auth=null}
      if(!auth) {
        const candidate=await privateJson<{candidate:boolean}>('candidate',{method:'POST',body:JSON.stringify({playerId}),signal:abort.signal})
        if(abort.signal.aborted)return
        if(!candidate.candidate){setVerifiedId(null);setMessage(null);if(expiry.current)clearTimeout(expiry.current);return}
        auth=await privateJson('session',{method:'POST',body:JSON.stringify({playerId,apiKey:getKey()}),signal:abort.signal})
      }
      if(abort.signal.aborted)return
      if(!auth||auth.playerId!==playerId||!Number.isFinite(auth.expiresAt)||auth.expiresAt*1000<=Date.now())throw new Error('Invalid verification response')
      setVerifiedId(playerId);setMessage(null)
      if(expiry.current)clearTimeout(expiry.current)
      // Renew after expiry rather than hiding the entry or repeatedly checking
      // a still-valid cookie. Recovery remains subject to the shared budget.
      expiry.current=setTimeout(()=>void check(),Math.max(50,auth.expiresAt*1000-Date.now()+50))
    }catch(error){
      if(abort.signal.aborted)return
      if(error instanceof LeadershipDenied&&error.status===403){
        setVerifiedId(null);setMessage(null);if(expiry.current)clearTimeout(expiry.current)
      }else setMessage('Leadership verification is temporarily unavailable. Retrying shortly.')
    }finally{if(cancel.current===abort)cancel.current=null}
  },[playerId,getKey])
  useEffect(()=>{
    const initial=setTimeout(()=>void verify(),0)
    let resume:ReturnType<typeof setTimeout>|undefined
    const focus=()=>{if(document.visibilityState==='visible'){clearTimeout(resume);resume=setTimeout(()=>void verify(),100)}}
    window.addEventListener('focus',focus);window.addEventListener('online',focus);document.addEventListener('visibilitychange',focus)
    return()=>{clearTimeout(initial);clearTimeout(resume);cancel.current?.abort();if(expiry.current)clearTimeout(expiry.current);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);document.removeEventListener('visibilitychange',focus)}
  },[verify])
  const verified=verifiedId===playerId
  useEffect(()=>{if(!message)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')void verify()},30000);return()=>clearInterval(timer)},[message,verify])
  const deny=useCallback((error?:LeadershipDenied)=>{
    if(error?.status===403){cancel.current?.abort();setVerifiedId(null);setMessage(null);if(expiry.current)clearTimeout(expiry.current)}
    else {setMessage('Leadership verification is temporarily unavailable. Retrying shortly.');void verify()}
  },[verify])
  const logout=useCallback(()=>{cancel.current?.abort();if(expiry.current)clearTimeout(expiry.current);setVerifiedId(null);setMessage(null);void closeLeadership()},[])
  return {verified,message,deny,verify,logout}
}
