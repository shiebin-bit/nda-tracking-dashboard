import {createRequire} from 'node:module';
import {describe,it,expect,vi} from 'vitest';
const {createTaskAlerts,preferences,localTime}=createRequire(import.meta.url)('../desktop/task-alerts.cjs');
function fixture(){
  const settings={taskAlerts:true,taskAlertTime:'09:00',lastTaskAlert:''};
  const save=vi.fn(async(day:string)=>{settings.lastTaskAlert=day;});
  const clock={now:new Date('2026-12-14T01:00:00Z')};
  const deps={save,read:()=>settings,now:()=>clock.now,available:()=>true,notify:vi.fn(),load:vi.fn(async()=>({total:3,expired:1,review:2}))};
  return {clock,settings,deps,tick:createTaskAlerts(deps).tick};
}
describe('daily Windows notification',()=>{
  it('is opt-in, observes Malaysia midnight and uses a safe default time',()=>{
    expect(preferences({taskAlertTime:'25:90'})).toEqual({enabled:false,time:'09:00'});
    expect(localTime(new Date('2026-12-14T16:00:00Z'))).toEqual({day:'2026-12-15',time:'00:00'});
  });
  it('checks at most once concurrently, skips completed days across restart and catches up only today',async()=>{
    const {clock,settings,deps,tick}=fixture();
    clock.now=new Date('2026-12-14T00:59:59Z');
    await tick();expect(deps.load).not.toHaveBeenCalled();
    clock.now=new Date('2026-12-14T01:00:00Z');
    await Promise.all([tick(),tick(true),tick()]);
    await createTaskAlerts(deps).tick(true);
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify).toHaveBeenCalledWith('NDA Tracker · 3 tasks','1 expired · 2 to review');
    clock.now=new Date('2026-12-18T10:00:00Z');
    await tick(true);expect(deps.notify).toHaveBeenCalledTimes(2);
    expect(settings.lastTaskAlert).toBe('2026-12-18');
  });
  it('uses singular labels for individual queues',async()=>{
    const {deps,tick}=fixture();
    deps.load.mockResolvedValueOnce({total:2,expired:0,review:0,follow:1,incomplete:1} as {total:number;expired:number;review:number});
    await tick();
    expect(deps.notify).toHaveBeenCalledWith('NDA Tracker · 2 tasks','1 follow-up due · 1 incomplete checklist');
  });
  it('stays silent while disabled, unsupported, empty, or failing to save',async()=>{
    const {settings,deps,tick}=fixture();
    settings.taskAlerts=false;await tick();settings.taskAlerts=true;
    deps.available=()=>false;await createTaskAlerts(deps).tick();
    expect(deps.load).not.toHaveBeenCalled();
    deps.available=()=>true;deps.load.mockResolvedValueOnce({total:0,expired:0,review:0});
    await tick();expect(deps.save).not.toHaveBeenCalled();
    deps.save.mockRejectedValueOnce(new Error('unavailable'));
    await expect(tick(true)).rejects.toThrow('unavailable');
    expect(deps.notify).not.toHaveBeenCalled();
    await tick(true);expect(deps.notify).toHaveBeenCalledOnce();
  });
});
