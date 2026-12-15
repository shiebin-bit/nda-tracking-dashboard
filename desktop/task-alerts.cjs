// Windows reminders use local preferences, independent of the Brevo scheduler.
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function localTime(now){
  const p=Object.fromEntries(clock.formatToParts(now).map(part=>[part.type,part.value]));
  return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
}
function preferences(settings){
  const time=settings.taskAlertTime;
  return {enabled:settings.taskAlerts===true,time:typeof time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)?time:'09:00'};
}
function createTaskAlerts({read,save,load,notify,available,now=()=>new Date()}){
  let checking=false,emptyUntil=0;
  async function tick(force=false){
    if(checking||!available())return;
    const current=now(),{day,time}=localTime(current);
    const due=()=>{
      const settings=read(),prefs=preferences(settings);
      return prefs.enabled&&settings.lastTaskAlert!==day&&time>=prefs.time;
    };
    if(!due()||(!force&&current.getTime()<emptyUntil))return;
    checking=true;
    try{
      const counts=await load(day);
      if(!available()||!due()||localTime(now()).day!==day)return;
      if(!counts.total){emptyUntil=current.getTime()+300000;return;}
      const lines=[];
      if(counts.expired)lines.push(counts.expired+' expired');
      if(counts.follow)lines.push(counts.follow+(counts.follow===1?' follow-up due':' follow-ups due'));
      if(counts.review)lines.push(counts.review+' to review');
      if(counts.expiring)lines.push(counts.expiring+' expiring soon');
      if(counts.incomplete)lines.push(counts.incomplete+(counts.incomplete===1?' incomplete checklist':' incomplete checklists'));
      await save(day);
      if(available()&&preferences(read()).enabled)notify('NDA Tracker · '+counts.total+(counts.total===1?' task':' tasks'),lines.join(' · '));
    }finally{checking=false;}
  }
  return {tick};
}
module.exports={localTime,preferences,createTaskAlerts};
