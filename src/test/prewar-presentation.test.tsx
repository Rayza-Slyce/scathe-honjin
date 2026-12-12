import{describe,it,expect,afterEach}from'vitest'
import{render,screen,cleanup}from'@testing-library/react'
import History from'../features/leadership/prewar/History'
import{day,warLabel,score,duration,freshness,MATCHUP_LEGEND,warRecord,leadingContributors}from'../features/leadership/prewar/presentation'
import type{PrewarSnapshot,WarHistory}from'../features/leadership/prewar/contract'
afterEach(cleanup)
const start=Date.UTC(2026,10,21,20)/1000
const war:WarHistory={warId:123,factionId:9,opponent:'A Long Named Opposing Faction',start,end:start+90000,outcome:'Win',score:1234,opponentScore:456,duration:90000,scoringMembers:10,rosterInReport:20,attacks:100,top5Share:.6,top10Share:1,contributors:[],source:'Official'}
describe('leadership presentation',()=>{
 it('labels historical wars by full opponent name and date',()=>{expect(warLabel(war)).toBe('A Long Named Opposing Faction · 21 Nov 2026');expect(warLabel(war)).not.toContain('123');expect(day(start)).toBe('21 Nov 2026');expect(score(1234.5)).toBe('1,234.50');expect(duration(90000)).toBe('1d 1h 0m');expect(warRecord(1,4)).toBe('1 win / 4 losses')})
 it('uses clear age and comparison labels without implying a guaranteed win',()=>{expect(freshness({estimate:1e6,estimateAt:start,freshness:'stale'})).toBe('Older than 30 days');expect(MATCHUP_LEGEND).toContain('SCATHE Stronger');expect(MATCHUP_LEGEND).toContain('Similar Estimated Strength');expect(MATCHUP_LEGEND).toContain('not guaranteed')})
 it('retains the highest cumulative scorers alongside recurring fighters',()=>{const members=Array.from({length:6},(_,i)=>({id:i+1,score:i===5?1000:10-i}));expect(leadingContributors(members,4).map(m=>m.id)).toEqual([1,2,3,6])})
 it('shows real history fields, member status and named per-war contributions',()=>{const s={generatedAt:start+86400,home:{id:48572,name:'SCATHE',members:[]},opponent:{id:9,name:'Opponent',members:[{id:7}]},notices:[],history:[war],historyOverview:[{factionId:9,wars:1,wins:1,losses:0,meanDuration:90000,meanParticipation:.5,meanTop5Share:.6,meanTop10Share:1,recurring:[{id:7,name:'Recurring Fighter',warsScored:1,top5Wars:1,attacks:12,score:345.5,currentMember:true,estimate:1e6,estimateAt:start,byWar:[{warId:123,attacks:12,score:345.5}]}]}]}as unknown as PrewarSnapshot;const{container}=render(<History snapshot={s}/>);expect(screen.getByText('Win against A Long Named Opposing Faction')).toBeInTheDocument();expect(container.textContent).not.toContain('Former Member');expect(container.textContent).toContain('Top 5 Appearances');expect(container.textContent).toContain('A Long Named Opposing Faction · 21 Nov 2026: 12 scoring hits / 345.50 war score');expect(container.textContent).not.toContain('#123');expect(container.textContent).not.toContain('Scorers / cohort')})
})
