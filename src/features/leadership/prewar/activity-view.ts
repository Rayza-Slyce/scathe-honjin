import{threeHourActivity,type ActivityAnalysis}from'./contract'
import{percent}from'./presentation'
export const ACTIVITY_NOTE='Activity means members observed online or idle. Times are UTC. Patterns may differ on war day.'
export const pointGap=(n:number|null)=>n===null?'—':`${n>0?'+':''}${(n*100).toFixed(1)} pts`
export function activityView(a:ActivityAnalysis){
 const periods=threeHourActivity(a.hours,a.warStartHour),known=periods.filter(p=>p.days>0)
 const busiest=known.length>=2?known.toSorted((a,b)=>b.opponentActive!-a.opponentActive!||a.startHour-b.startHour)[0]:null
 const quietest=known.length>=2?known.toSorted((a,b)=>a.opponentActive!-b.opponentActive!||a.startHour-b.startHour)[0]:null
 const advantage=known.filter(p=>p.difference!>0).toSorted((a,b)=>b.difference!-a.difference!||a.startHour-b.startHour)[0]
 const start=a.profiles.find(p=>p.utcHour===a.warStartHour)
 const hour=a.warStartHour===null?'Unknown':String(a.warStartHour).padStart(2,'0')+':00 UTC'
 const evidence=(p:typeof busiest)=>p?`${percent(p.opponentActive)} active · ${p.days} observed day${p.days===1?'':'s'}`:'Not enough observed periods'
 return{periods,daily:a.daily.filter(d=>d.hours>0),cards:[
 {title:'Opponent most active',value:busiest?busiest.label+' UTC':'Not established',detail:evidence(busiest)},
 {title:'Opponent quietest',value:quietest?quietest.label+' UTC':'Not established',detail:evidence(quietest)},
 {title:'SCATHE activity advantage',value:advantage?advantage.label+' UTC':'None observed',detail:advantage?`${percent(advantage.homeActive)} vs ${percent(advantage.opponentActive)} · ${advantage.days} day${advantage.days===1?'':'s'}`:'In the available matching hours'},
 {title:'Scheduled war-start hour',value:hour,detail:start?`${percent(start.homeActive)} vs ${percent(start.opponentActive)} · ${start.days} observed day${start.days===1?'':'s'}`:'No observations at this UTC hour'}]}
}
