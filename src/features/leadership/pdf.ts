import {PDFDocument,rgb,type PDFFont} from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import {money,decimalUnits,type Member,type WarView} from './types'

// Approved desktop format only: A4 landscape, cohesive rows, clear group
// headings. All war/member data is supplied by a fresh authorised report read.
const WIDTH=841.8897638,HEIGHT=595.2755906,MARGIN=24,CW=WIDTH-48,ROW=20,HEAD=40
const COLS=[20,136,38,34,26,38,60,48,64,66,88,88,CW-706]
const ink=rgb(.094,.129,.176),gray=rgb(.345,.396,.459),red=rgb(.647,.129,.216),green=rgb(.086,.376,.278)
const zebra=rgb(.949,.957,.969),line=rgb(.85,.875,.902),white=rgb(1,1,1)
export function pdfGroups(count:number):number[]{
  if(count<1)throw new Error('No report members')
  const first=17,normal=22,last=20,single=14
  if(count<=single)return[count]
  const result=[Math.min(first,count-1)];let remaining=count-result[0]
  while(remaining>last){const take=Math.min(normal,remaining-last);result.push(take);remaining-=take}
  if(remaining)result.push(remaining)
  return result
}
const integer=(n:number,signed=false)=>(signed&&n>=0?'+':'')+n.toLocaleString('en-GB')
export async function createWarPdf(view:WarView):Promise<Uint8Array>{
  if(!view.reportReady||view.status!=='reconciled'||!view.metrics||view.metrics.differences.length)throw new Error('Final reconciliation is required')
  const doc=await PDFDocument.create();doc.registerFontkit(fontkit)
  const asset=async(path:string)=>{const r=await fetch(path);if(!r.ok)throw new Error('Report artwork unavailable');return new Uint8Array(await r.arrayBuffer())}
  const [regular,bold,banner]=await Promise.all([asset('/assets/report-fonts/DejaVuSans.ttf'),asset('/assets/report-fonts/DejaVuSans-Bold.ttf'),asset('/assets/scathe-banner.jpg')])
  const normal=await doc.embedFont(regular,{subset:true}),strong=await doc.embedFont(bold,{subset:true}),image=await doc.embedJpg(banner)
  const war=view.war,totals=view.metrics.totals
  const members=[...view.metrics.members].sort((a,b)=>{const d=decimalUnits(b.net_score)-decimalUnits(a.net_score);return d?(d>0n?1:-1):b.ow-a.ow||a.id-b.id})
  const groups=pdfGroups(members.length);let offset=0
  const utc=(t:number,seconds=false)=>new Date(t*1000).toLocaleString('en-GB',{timeZone:'UTC',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',...(seconds?{second:'2-digit'}:{})}).replace(',','').toUpperCase()+' UTC'
  doc.setTitle(`${war.home.name} vs ${war.away.name} - Final War Leaderboard`);doc.setAuthor('SCATHE HONJIN')
  for(let pageIndex=0;pageIndex<groups.length;pageIndex++){
    const page=doc.addPage([WIDTH,HEIGHT]),size=groups[pageIndex],last=pageIndex===groups.length-1
    const text=(value:string|number,x:number,y:number,fontSize=9.5,isBold=false,color=ink,align:'left'|'right'|'center'='left',maxWidth?:number)=>{
      const s=String(value),font:PDFFont=isBold?strong:normal,w=font.widthOfTextAtSize(s,fontSize)
      if(maxWidth!==undefined&&w>maxWidth+.3)throw new Error('A report column needs more space; download stopped instead of clipping')
      page.drawText(s,{x:align==='right'?x-w:align==='center'?x-w/2:x,y,size:fontSize,font,color})
    }
    const rect=(x:number,y:number,w:number,h:number,color=white)=>page.drawRectangle({x,y,width:w,height:h,color})
    const rule=(x:number,y:number,x2:number,y2:number,thickness=.4,color=line)=>page.drawLine({start:{x,y},end:{x:x2,y:y2},thickness,color})
    page.drawImage(image,{x:MARGIN,y:HEIGHT-49,width:110,height:25.12})
    text(war.home.name.toUpperCase()+' | RANKED WAR RESULTS',150,HEIGHT-34,14,true,ink,'left',CW-225)
    text('WAR '+war.id,WIDTH-MARGIN,HEIGHT-33,8.4,false,gray,'right')
    rule(MARGIN,29,WIDTH-MARGIN,29)
    text(war.home.name.toUpperCase()+' | '+war.away.name.toUpperCase(),MARGIN,16,7.3,false,gray)
    text(`${pageIndex+1} / ${groups.length}`,WIDTH-MARGIN,16,7.5,false,gray,'right')
    if(pageIndex===0){
      text(war.home.name.toUpperCase(),MARGIN,HEIGHT-65,9.2,true,gray)
      text(war.home.official_score===null?'—':integer(war.home.official_score),MARGIN,HEIGHT-91,24,true)
      text('VS',202,HEIGHT-83,8.5,false,gray)
      text(war.away.name.toUpperCase(),246,HEIGHT-65,9.2,true,gray,'left',230)
      text(war.away.official_score===null?'—':integer(war.away.official_score),246,HEIGHT-91,24,true)
      rect(505,HEIGHT-87,44,21,ink)
      text(war.winner_id===war.home.id?'WIN':war.winner_id?'LOSS':'DRAW',527,HEIGHT-80,9,true,white,'center')
      const margin=(war.home.official_score??0)-(war.away.official_score??0)
      text('OFFICIAL MARGIN',WIDTH-MARGIN,HEIGHT-65,7.4,false,gray,'right');text(integer(margin,true),WIDTH-MARGIN,HEIGHT-90,22,true,margin>=0?green:red,'right')
      text(utc(war.start)+' - '+utc(war.end!,true),MARGIN,HEIGHT-109,8.5,false,gray)
      const duration=war.end!-war.start,h=Math.floor(duration/3600),m=Math.floor(duration%3600/60),s=duration%60
      text(`DURATION ${h}h ${String(m).padStart(2,'0')}m ${String(s).padStart(2,'0')}s`,WIDTH-MARGIN,HEIGHT-109,8.5,false,gray,'right')
      rect(MARGIN,HEIGHT-154,CW,38,zebra)
      const stats=[['OFFENSIVE WINS',integer(totals.ow)],['OFFENSIVE LOSSES',integer(totals.ol)],['DEFENSIVE WINS',integer(totals.dw)],['DEFENSIVE DEFEATS',integer(totals.dl)],['WIN/LOSS RATIO',totals.wl],['NET HITS',integer(totals.net_hits,true)],['NET WAR SCORE',money(totals.net_score,true)]]
      stats.forEach(([label,value],i)=>{const x=MARGIN+i*CW/7;text(label,x+8,HEIGHT-129,7.2,true,gray);text(value,x+8,HEIGHT-147,13.5,true,i>=5?(value.startsWith('-')?red:green):ink)})
      text(`Defensive defeats: ${totals.known_dl} known / ${totals.anonymous_dl} anonymous   |   Friendly Protection: ${totals.friendly_given} separate hospitalisations`,MARGIN,HEIGHT-167,8.2,false,gray)
    }else{
      text('MEMBER LEADERBOARD',MARGIN,HEIGHT-62,10.2,true)
      text(`${offset+1}-${offset+size} of ${members.length} | Exact Net War Score descending`,WIDTH-MARGIN,HEIGHT-62,8,false,gray,'right')
    }
    let top=pageIndex===0?HEIGHT-175:HEIGHT-70
    rect(MARGIN,top-HEAD,CW,HEAD,ink)
    const starts=COLS.map((_,i)=>MARGIN+COLS.slice(0,i).reduce((a,b)=>a+b,0))
    text('#',starts[0]+COLS[0]/2,top-25,8.5,true,white,'center')
    text('MEMBER LEADERBOARD',starts[1]+4,top-16,8.3,true,white);text('Name / Torn ID',starts[1]+4,top-30,8,false,white)
    for(const [title,a,b,labelA,labelB] of [['Offence',2,3,'Wins','Losses'],['Defence',4,5,'Wins','Defeats']] as const){
      text(title,starts[a]+(COLS[a]+COLS[b])/2,top-14,9,true,white,'center')
      text(labelA,starts[a]+COLS[a]/2,top-31,8,false,white,'center');text(labelB,starts[b]+COLS[b]/2,top-31,8,false,white,'center')
    }
    for(const [i,a,b] of [[6,'Win/Loss','Ratio'],[7,'Net','Hits'],[8,'Score','Earned'],[9,'Score','Conceded'],[10,'Net War Score','(derived)'],[11,'Defeats','Known / Anonymous'],[12,'Friendly Protection','Given / Received']] as const){
      text(a,starts[i]+COLS[i]/2,top-15,i===12?8:8.5,i!==12,white,'center',COLS[i]-6);text(b,starts[i]+COLS[i]/2,top-30,8,false,white,'center',COLS[i]-6)
    }
    rule(MARGIN,top-HEAD,WIDTH-MARGIN,top-HEAD,.8,red);top-=HEAD
    const row=(m:Member,rank:number|null,j:number,total=false)=>{
      rect(MARGIN,top-ROW,CW,ROW,total?rgb(.906,.925,.945):j%2?zebra:white)
      const net=decimalUnits(m.net_score);rect(starts[10],top-ROW,COLS[10],ROW,net>0n?rgb(.918,.957,.937):net<0n?rgb(.976,.925,.937):rgb(.914,.929,.945))
      const values=[rank??'',m.name,integer(m.ow),integer(m.ol),integer(m.dw),integer(m.dl),m.wl,integer(m.net_hits,true),money(m.earned),money(m.conceded),money(m.net_score,true),`${m.known_dl} / ${m.anonymous_dl}`,`${m.friendly_given} / ${m.friendly_received}`]
      values.forEach((value,i)=>{
        const x=starts[i],width=COLS[i]
        if(i===1){text(value,x+4,top-(total?12:8.8),9.4,true,ink,'left',width-8);if(!total)text(m.id,x+4,top-17,7,false,gray)}
        else if([0,11,12].includes(i))text(value,x+width/2,top-13.2,i===0?8.8:9.1,total,i===0?gray:ink,'center',width-(i===0?6:9))
        else {const valueSign=i===10?net:i===7?BigInt(m.net_hits):0n;text(value,x+width-4,top-13.2,i===10?10.1:9.5,total||[6,7,10].includes(i),valueSign>0n?green:valueSign<0n?red:ink,'right',width-8)}
      })
      for(const i of [8,11])rule(starts[i],top,starts[i],top-ROW,.3)
      if(total)rule(MARGIN,top,WIDTH-MARGIN,top,.65)
      top-=ROW
    }
    for(let j=0;j<size;j++)row(members[offset+j],offset+j+1,j)
    if(last){
      row({...totals,name:'WAR TOTAL'},null,size,true)
      const notes=['Win/Loss = (offensive wins + defensive wins) / (offensive losses + defensive defeats). Net Hits = offensive wins - defensive defeats.',
        'Net War Score = earned - conceded (derived, not an official rank). Unbeaten = wins, zero losses; dash = no finished record. Sorted by exact Net War Score.',
        'Friendly Protection is excluded from enemy losses; confirmed anonymous war defeats are included. Figures do not prove avoidability or negligence.']
      notes.forEach((n,i)=>text(n,MARGIN,top-10-i*10.5,8,false,gray,'left',CW))
    }
    offset+=size
  }
  return doc.save()
}
export async function downloadWarPdf(view:WarView):Promise<void>{
  const bytes=await createWarPdf(view)
  const blob=new Blob([new Uint8Array(bytes)],{type:'application/pdf'}),url=URL.createObjectURL(blob)
  const a=document.createElement('a');a.href=url
  a.download=`SCATHE-${view.war.away.name.replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').toUpperCase()}-WAR-${view.war.id}-${new Date(view.war.end!*1000).toISOString().slice(0,10)}.pdf`
  a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
