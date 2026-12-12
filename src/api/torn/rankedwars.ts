import {requestTornJson} from './client'
import type {PublicWarReport} from '../../features/leadership/prewar/contract'
export interface RankedWarEntry {id:number;start:number;end:number;winner:number|null;factions:{id:number;name:string;score:number}[]}
export async function fetchRankedWarHistory(id:number,offset:number,key:string,fetcher:typeof fetch=fetch):Promise<RankedWarEntry[]> {
 const data=await requestTornJson<{rankedwars:RankedWarEntry[]}>(`faction/${id}/rankedwars?limit=20&offset=${offset}`,key,fetcher)
 if(!Array.isArray(data.rankedwars))throw new Error('Invalid official history response')
 return data.rankedwars
}
export async function fetchRankedWarReport(id:number,key:string,fetcher:typeof fetch=fetch):Promise<PublicWarReport> {
 const data=await requestTornJson<{rankedwarreport:PublicWarReport}>(`faction/${id}/rankedwarreport`,key,fetcher),r=data.rankedwarreport
 if(r?.id!==id||!r.end||r.end>Date.now()/1000||r.factions?.length!==2)throw new Error('Invalid completed official report')
 return {id:r.id,start:r.start,end:r.end,winner:r.winner,factions:r.factions.map(f=>({id:f.id,name:f.name,score:f.score,attacks:f.attacks,members:f.members.map(m=>({id:m.id,name:m.name,attacks:m.attacks,score:m.score}))}))}
}
