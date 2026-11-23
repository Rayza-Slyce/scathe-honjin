export interface Member {
  id:number;name:string;ow:number;ol:number;dw:number;dl:number;wins:number;losses:number;wl:string;net_hits:number
  earned:string;conceded:string;net_score:string;known_dl:number;anonymous_dl:number;friendly_given:number;friendly_received:number
  off_assist:number;off_interrupted:number;off_stalemate:number;off_escape:number
  def_assist:number;def_interrupted:number;def_stalemate:number;def_escape:number
}
export interface War {
  id:number;start:number;end:number|null;winner_id:number|null
  home:{id:number;name:string;official_score:number|null};away:{id:number;name:string;official_score:number|null}
}
export interface WarSummary {war:War;status:string;lastCollectedAt:number|null;updatedAt:number;message:string|null}
export interface WarView extends WarSummary {
  metrics:{members:Member[];totals:Member;differences:string[];uniqueAttacks:number;categoryCounts:Record<string,number>}|null
  reportReady:boolean;coverage:{covered_from:number;covered_to:number|null;complete:number}|null;serverTime:number
}
export interface WarList {wars:WarSummary[];collector:{discovered_at:number|null;status:string}|null;serverTime:number}
export interface WarEvent {id:number;ended:number;started:number;kind:string;result:string;attackerId:number|null;attackerName:string|null;stealthed:boolean;presence:string;presenceObservedAt:number|null}
export type Sort='net'|'defeats'|'ratio'|'hits'|'net-hits'|'conceded'|'name'
export function decimalUnits(value:string):bigint {
  if(!/^-?\d+(?:\.\d{1,8})?$/.test(value))throw new Error('Invalid score')
  const [whole,part='']=value.replace('-','').split('.')
  return (BigInt(whole)*100_000_000n+BigInt(part.padEnd(8,'0')))*(value.startsWith('-')?-1n:1n)
}
export function money(value:string,signed=false):string {
  const u=decimalUnits(value);const neg=u<0n;const cents=((neg?-u:u)+500_000n)/1_000_000n
  return (neg?'-':signed?'+':'')+(cents/100n).toLocaleString('en-GB')+'.'+String(cents%100n).padStart(2,'0')
}
export function compareMembers(sort:Sort,a:Member,b:Member):number {
  const sign=(d:bigint)=>d>0n?1:d<0n?-1:0
  let result=0
  if(sort==='name')result=a.name.localeCompare(b.name)
  if(sort==='net'||sort==='conceded')result=sign(decimalUnits(b[sort==='net'?'net_score':'conceded'])-decimalUnits(a[sort==='net'?'net_score':'conceded']))
  if(sort==='hits')result=b.ow-a.ow
  if(sort==='defeats')result=b.dl-a.dl
  if(sort==='net-hits')result=b.net_hits-a.net_hits
  if(sort==='ratio') {
    const group=(m:Member)=>!m.losses?(m.wins?2:0):1
    result=group(b)-group(a)
    if(!result&&a.losses&&b.losses)result=sign(BigInt(b.wins)*BigInt(a.losses)-BigInt(a.wins)*BigInt(b.losses))
  }
  return result||sign(decimalUnits(b.net_score)-decimalUnits(a.net_score))||b.ow-a.ow||a.id-b.id
}
