import {useCallback,useEffect,useRef,useState} from 'react'
import {closeLeadership,privateJson} from './client'

export function useLeadership(playerId:number,getKey:(()=>string)|undefined) {
  const [verifiedId,setVerifiedId]=useState<number|null>(null)
  const [message,setMessage]=useState<string|null>(null)
  const cancel=useRef<AbortController|null>(null)
  const expiry=useRef<ReturnType<typeof setTimeout>|null>(null)
  const deny=useCallback(()=>{setVerifiedId(null);setMessage('Leadership verification expired or access was revoked. Return to WAR and retry.');if(expiry.current)clearTimeout(expiry.current)},[])
  const verify=useCallback(async()=>{
    if(!getKey||(cancel.current&&!cancel.current.signal.aborted))return
    const abort=new AbortController();cancel.current=abort
    try {
      let auth:{playerId:number;expiresAt:number}|null=null
      try{auth=await privateJson('session',{signal:abort.signal})}catch{ /* Bootstrap after normal member verification. */ }
      if(auth&&auth.playerId!==playerId){await closeLeadership();auth=null}
      if(!auth) {
        const candidate=await privateJson<{candidate:boolean}>('candidate',{method:'POST',body:JSON.stringify({playerId}),signal:abort.signal})
        if(!candidate.candidate){if(!abort.signal.aborted){setVerifiedId(null);setMessage(null)}return}
        // Discovery is not authentication: the server checks Torn ownership.
        auth=await privateJson('session',{method:'POST',body:JSON.stringify({playerId,apiKey:getKey()}),signal:abort.signal})
      }
      if(abort.signal.aborted||auth!.playerId!==playerId)return
      setVerifiedId(playerId);setMessage(null)
      if(expiry.current)clearTimeout(expiry.current)
      expiry.current=setTimeout(deny,Math.max(0,auth!.expiresAt*1000-Date.now()))
    }catch{if(!abort.signal.aborted){setVerifiedId(null);setMessage('Leadership verification is temporarily unavailable. Revisit WAR or focus the app to retry.')}}
    finally{if(cancel.current===abort)cancel.current=null}
  },[playerId,getKey,deny])
  useEffect(()=>{const initial=setTimeout(()=>void verify(),0);const focus=()=>{if(document.visibilityState==='visible')void verify()};window.addEventListener('focus',focus)
    return()=>{clearTimeout(initial);cancel.current?.abort();if(expiry.current)clearTimeout(expiry.current);window.removeEventListener('focus',focus)}
  },[verify])
  const verified=verifiedId===playerId
  useEffect(()=>{if(!message||verified)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')void verify()},30000);return()=>clearInterval(timer)},[message,verified,verify])
  const logout=useCallback(()=>{cancel.current?.abort();setVerifiedId(null);void closeLeadership()},[])
  return {verified,message,deny,verify,logout}
}
