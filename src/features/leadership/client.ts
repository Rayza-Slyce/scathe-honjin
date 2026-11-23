export class LeadershipDenied extends Error {}
export async function privateJson<T>(path:string,options:RequestInit={}):Promise<T> {
  const response=await fetch('/api/leadership/'+path,{...options,credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}})
  if(response.status===401||response.status===403)throw new LeadershipDenied('Leadership access must be verified again.')
  if(!response.ok)throw new Error(response.status===503?'Leadership is waiting for shared collection capacity. Try again shortly.':'Leadership data is temporarily unavailable.')
  return response.json() as Promise<T>
}
export async function closeLeadership():Promise<void> {
  try{await privateJson('logout',{method:'POST',body:'{}'})}catch{/* Server expiry still bounds an unreachable logout. */}
}
