/* V10.34 Horario del equipo: cada quien marca entrada, almuerzo y salida; el sistema saca extras y faltantes.
   TecniHorario.create({store,me,canManage,now,toast}) → {view(el),home(el),refresh()}
   store: load(desde,hasta) · mark(tipo) · saveDay(datos) · approve(id) · saveSchedule(datos) */
(function(){
  "use strict";
  const STEPS=[["clock_in","Entrada","☀️","Marcar entrada"],["lunch_out","Salida a almorzar","🍽️","Salgo a almorzar"],["lunch_in","Regreso del almuerzo","💪","Ya volví del almuerzo"],["clock_out","Salida","🌙","Marcar salida"]];
  const DAYS=["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"],DSHORT=["dom","lun","mar","mié","jue","vie","sáb"];
  const MONTHS=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const TYPES={normal:"Día normal",permiso:"Permiso",incapacidad:"Incapacidad",vacaciones:"Vacaciones"};
  const DEFAULT={days:{1:["08:00","13:00","14:00","17:00"],2:["08:00","13:00","14:00","17:00"],3:["08:00","13:00","14:00","17:00"],4:["08:00","13:00","14:00","17:00"],5:["08:00","13:00","14:00","17:00"]},tolerance_min:10};
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
  const pad=n=>String(n).padStart(2,"0");
  // Las fechas se manejan como texto AAAA-MM-DD para que la zona horaria del equipo no las corra
  const toD=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(Date.UTC(y,m-1,d))};
  const iso=d=>d.toISOString().slice(0,10);
  const add=(s,n)=>{const d=toD(s);d.setUTCDate(d.getUTCDate()+n);return iso(d)};
  const dow=s=>toD(s).getUTCDay();
  const mins=t=>{if(!t)return null;const [h,m]=t.split(":").map(Number);return h*60+m};
  const clock=t=>{const m=mins(t);if(m==null)return "—";const h=Math.floor(m/60);return `${h%12||12}:${pad(m%60)} ${h<12?"a. m.":"p. m."}`};
  const dur=m=>{m=Math.round(Math.abs(m));const h=Math.floor(m/60),r=m%60;return h?(r?`${h} h ${r} min`:`${h} h`):`${r} min`};
  const bogota=d=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(d).map(x=>[x.type,x.value]));return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`}};

  // Festivos de Colombia (Ley Emiliani: algunos pasan al lunes siguiente)
  const hCache={};
  function holidays(y){
    if(hCache[y])return hCache[y];const out={};
    const a=y%19,b=Math.floor(y/100),c=y%100,d=b>>2,e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=c>>2,k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),mo=Math.floor((h+l-7*m+114)/31),da=(h+l-7*m+114)%31+1;
    const easter=`${y}-${pad(mo)}-${pad(da)}`,monday=s=>add(s,(8-dow(s))%7);
    [["01-01","Año Nuevo"],["05-01","Día del Trabajo"],["07-20","Independencia"],["08-07","Batalla de Boyacá"],["12-08","Inmaculada Concepción"],["12-25","Navidad"]].forEach(([s,n])=>out[`${y}-${s}`]=n);
    [["01-06","Reyes Magos"],["03-19","San José"],["06-29","San Pedro y San Pablo"],["08-15","Asunción"],["10-12","Día de la Raza"],["11-01","Todos los Santos"],["11-11","Independencia de Cartagena"]].forEach(([s,n])=>out[monday(`${y}-${s}`)]=n);
    [[-3,"Jueves Santo"],[-2,"Viernes Santo"],[43,"Ascensión"],[64,"Corpus Christi"],[71,"Sagrado Corazón"]].forEach(([n,t])=>out[add(easter,n)]=t);
    return hCache[y]=out;
  }
  const holiday=s=>holidays(+s.slice(0,4))[s]||"";

  // El horario que aplica ese día: el propio de la persona si tiene; si no, el del equipo
  function scheduleFor(schedules,pid,date){
    const pick=list=>list.filter(s=>s.valid_from<=date).sort((a,b)=>b.valid_from.localeCompare(a.valid_from))[0];
    const own=pick(schedules.filter(s=>s.profile_id===pid));
    if(own&&own.days)return own;
    return pick(schedules.filter(s=>!s.profile_id))||DEFAULT;
  }
  const span=d=>!d?0:d.length===4?mins(d[1])-mins(d[0])+mins(d[3])-mins(d[2]):mins(d[1])-mins(d[0]);

  /* Un día → {status,worked,expected,extra,missing,special}
     status: rest libre · off justificado · none sin marcas · live va en curso · bad falta una marca · ok */
  function calcDay({entry,date,schedule,today,nowTime,since}){
    const hol=holiday(date),sunday=dow(date)===0,plan=hol?null:schedule.days[dow(date)]||null;
    const r={date,entry,plan,holiday:hol,status:"rest",worked:0,expected:span(plan),extra:0,missing:0,special:0};
    const e=entry||{};
    if(e.day_type&&e.day_type!=="normal"){r.status="off";r.expected=0;return r}
    if(!e.clock_in){
      if(e.lunch_out||e.lunch_in||e.clock_out)r.status="bad";
      else if(!r.expected||date>today||!since||date<since)r.status=r.expected&&date>=today?"future":"rest";
      else if(date===today)r.status="future";
      else{r.status="none";r.missing=r.expected}
      return r;
    }
    const a=mins(e.clock_in),b=mins(e.lunch_out),c=mins(e.lunch_in),d=mins(e.clock_out);
    if(d==null){
      if(date!==today){r.status="bad";return r}
      const n=Math.max(mins(nowTime),a);r.status="live";
      r.worked=b==null?n-a:c==null?b-a:b-a+Math.max(0,n-c);return r;
    }
    if((b==null)!==(c==null)){r.status="bad";return r}
    r.worked=b==null?d-a:b-a+d-c;
    r.status="ok";
    if(hol||sunday){r.special=r.worked;return r}
    const diff=r.worked-r.expected;
    if(Math.abs(diff)>(schedule.tolerance_min??10)){if(diff>0)r.extra=diff;else r.missing=-diff}
    return r;
  }
  function sum(days){const t={worked:0,expected:0,extra:0,missing:0,special:0,bad:0,review:0};
    days.forEach(d=>{t.worked+=d.worked;if(["ok","none"].includes(d.status))t.expected+=d.expected;t.extra+=d.extra;t.missing+=d.missing;t.special+=d.special;if(d.status==="bad")t.bad++;if(d.entry&&d.entry.review==="pending")t.review++});
    t.balance=t.extra-t.missing;return t}

  function period(kind,anchor){
    const [y,m,d]=anchor.split("-").map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate(),M=`${y}-${pad(m)}-`;
    if(kind==="semana"){const from=add(anchor,-((dow(anchor)+6)%7)),to=add(from,6);return {from,to,label:`${+from.slice(8)} ${MONTHS[+from.slice(5,7)-1].slice(0,3)} al ${+to.slice(8)} ${MONTHS[+to.slice(5,7)-1].slice(0,3)}`}}
    if(kind==="mes")return {from:M+"01",to:M+pad(last),label:`${MONTHS[m-1]} ${y}`};
    return d<=15?{from:M+"01",to:M+"15",label:`1 al 15 de ${MONTHS[m-1]}`}:{from:M+"16",to:M+pad(last),label:`16 al ${last} de ${MONTHS[m-1]}`};
  }

  const CSS=`
  .hr{--hr-g:#16835f;--hr-r:#b42318;--hr-p:#6b4fc4;color:#20222a}
  .hr [hidden]{display:none!important}
  .hr-tabs,.hr-seg{display:inline-flex;gap:4px;background:#fff;border:1px solid #eadfe8;border-radius:999px;padding:4px;max-width:100%;overflow:auto}
  .hr-tabs{margin-bottom:16px}
  .hr-tabs button,.hr-seg button{border:0;background:none;border-radius:999px;padding:9px 15px;font:600 13px var(--fd,"Fredoka",system-ui);color:#4a5160;cursor:pointer;white-space:nowrap}
  .hr-tabs button.on{background:#EC008C;color:#fff}.hr-seg button{padding:7px 12px;font-size:12px}.hr-seg button.on{background:#20222a;color:#fff}
  .hr button:focus-visible,.hr-modal button:focus-visible{outline:3px solid rgba(0,174,239,.55);outline-offset:2px}
  .hr-card{background:#fff;border:1px solid #f0e6ef;border-radius:22px;padding:20px;box-shadow:0 10px 30px rgba(120,60,110,.06);margin-bottom:16px}
  .hr-day{display:grid;grid-template-columns:minmax(240px,1fr) minmax(0,1.5fr);gap:26px;align-items:center}
  .hr-now{text-align:center}.hr-now time{display:block;font:600 44px/1 var(--fd,"Fredoka",system-ui);font-variant-numeric:tabular-nums}
  .hr-now p{margin:7px 0 16px;font-size:13px;color:#5a6170}
  .hr-go{width:100%;border:0;border-radius:18px;padding:18px;background:#EC008C;color:#fff;font:600 19px var(--fd,"Fredoka",system-ui);cursor:pointer;box-shadow:0 5px 0 #b3006b}
  .hr-go:active{transform:translateY(3px);box-shadow:0 2px 0 #b3006b}.hr-go[disabled]{opacity:.6;cursor:wait}
  .hr-link{border:0;background:none;color:#a1005f;font:600 13px var(--fd,"Fredoka",system-ui);cursor:pointer;padding:10px;text-decoration:underline;text-underline-offset:3px}
  .hr-done{background:#e5f6ef;color:#0f6346;border-radius:18px;padding:16px;font:600 16px/1.35 var(--fd,"Fredoka",system-ui)}
  .hr-steps{list-style:none;margin:0;padding:0;display:grid;gap:6px}
  .hr-steps li{display:flex;align-items:center;gap:12px;padding:11px 14px;border-radius:14px;background:#f7f5fa;font-size:14px;color:#5a6170}
  .hr-steps li b{margin-left:auto;font:600 15px var(--fd,"Fredoka",system-ui);font-variant-numeric:tabular-nums;color:#20222a}
  .hr-steps li.done{background:#e5f6ef;color:#20222a}.hr-steps li.next{background:#ffeaf5;color:#20222a;box-shadow:inset 0 0 0 2px #EC008C}
  .hr-steps span{font-size:18px}.hr-steps small{color:#6a7180}
  .hr-nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:14px 20px}
  .hr-nums div span{display:block;font-size:12px;color:#5a6170}.hr-nums div strong{display:block;font:600 21px/1.25 var(--fd,"Fredoka",system-ui);font-variant-numeric:tabular-nums}
  .hr .pos{color:var(--hr-g)}.hr .neg{color:var(--hr-r)}.hr .spe{color:var(--hr-p)}.hr .mut{color:#6a7180}
  .hr-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px}.hr-bar h3{margin:0;font-size:17px}
  .hr-step{display:inline-flex;align-items:center;gap:4px;font:600 14px var(--fd,"Fredoka",system-ui)}.hr-step button{border:0;background:#f3eefc;width:34px;height:34px;border-radius:50%;font-size:17px;cursor:pointer;color:#20222a}.hr-step button[disabled]{opacity:.35}.hr-step span{min-width:134px;text-align:center}
  .hr-sp{margin-left:auto}
  .hr-scroll{overflow-x:auto}
  .hr table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
  .hr th{text-align:left;font:600 12px var(--fd,"Fredoka",system-ui);color:#4a5160;padding:9px 10px;border-bottom:2px solid #e6dcf6;background:none;white-space:nowrap}
  .hr td{padding:10px;border-bottom:1px solid #f0ecf3;white-space:nowrap}.hr td.n,.hr th.n{text-align:right}
  .hr tr.rest td{color:#6a7180}.hr tbody tr.click{cursor:pointer}.hr tbody tr.click:hover{background:#fff5fa}
  .hr-tag{display:inline-block;border-radius:999px;padding:3px 9px;font:600 11.5px var(--fd,"Fredoka",system-ui);background:#eeeaf3;color:#4a5160}
  .hr-tag.g{background:#d9f3e8;color:#0f6346}.hr-tag.y{background:#fff0c2;color:#6d4b00}.hr-tag.r{background:#ffe3df;color:#97180d}.hr-tag.p{background:#ebe4ff;color:#4b3297}
  .hr-team{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:10px}
  .hr-team>div{display:flex;align-items:center;gap:10px;background:#f7f5fa;border-radius:14px;padding:10px 12px;font-size:13px;min-width:0}
  .hr-team small{display:block;color:#5a6170;margin-top:2px}
  .hr-dot{width:11px;height:11px;border-radius:50%;background:#c3c7d0;flex:none}.hr-dot.g{background:#22a06b}.hr-dot.y{background:#f0b400}.hr-dot.b{background:#7c6cf0}
  .hr-note{font-size:12.5px;line-height:1.5;color:#5a6170;margin:12px 0 0}
  .hr-warn{background:#fff6da;border-radius:14px;padding:12px 14px;font-size:13px;margin-bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  .hr-btn{border:0;border-radius:999px;background:#f3eefc;color:#20222a;padding:8px 14px;font:600 12.5px var(--fd,"Fredoka",system-ui);cursor:pointer}.hr-btn.m{background:#EC008C;color:#fff}
  .hr-modal{position:fixed;inset:0;z-index:900;background:rgba(40,20,45,.45);display:grid;place-items:center;padding:16px;overflow:auto}
  .hr-modal form{background:#fff;border-radius:24px;padding:22px;width:min(460px,100%);color:#20222a}.hr-modal h3{margin:0 0 4px;font:600 19px var(--fd,"Fredoka",system-ui)}.hr-modal p{margin:0 0 14px;font-size:13px;color:#5a6170}
  .hr-f{display:grid;grid-template-columns:1fr 1fr;gap:12px}.hr-f .w{grid-column:1/-1}
  .hr-f label,.hr-set label{font-size:12px;font-weight:700;color:#414552;display:grid;gap:5px}
  .hr input,.hr select,.hr-modal input,.hr-modal select{border:1px solid #d9dde6;border-radius:11px;padding:10px;font-family:inherit;font-size:14px;font-weight:500;background:#fff;color:#20222a;width:100%;min-width:0;box-sizing:border-box}
  .hr-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:18px}
  .hr-err{color:#97180d;font-size:13px;font-weight:700;margin-top:10px}
  .hr-week{display:grid;gap:8px;margin:16px 0}.hr-week>div{display:grid;grid-template-columns:120px repeat(4,minmax(0,1fr)) 74px;gap:8px;align-items:center;font-size:13px}
  .hr-week>div.h{font-size:11.5px;color:#5a6170;font-weight:700}.hr-week .ck{display:flex;align-items:center;gap:8px;font-size:13px}.hr-week .ck input{width:18px;height:18px;flex:none}.hr-week .tm span{display:none;font-size:11.5px;color:#5a6170}.hr-week output{text-align:right;color:#5a6170}
  .hr-set{display:flex;gap:14px;flex-wrap:wrap}.hr-set label{min-width:190px}
  .hr-home{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#fff;border:1px solid #f0e6ef;border-radius:18px;padding:10px 14px;margin:0 0 14px;font-size:13px}.hr-home strong{font:600 14px var(--fd,"Fredoka",system-ui)}.hr-home .hr-btn{margin-left:auto;padding:10px 18px;font-size:13.5px}
  @media(max-width:760px){.hr-day{grid-template-columns:1fr;gap:18px}.hr-card{padding:15px;border-radius:18px}.hr-sp{margin-left:0}
    .hr-week>div{grid-template-columns:1fr 1fr;padding-bottom:10px;border-bottom:1px solid #f0ecf3}.hr-week>div.h{display:none}.hr-week .tm span{display:block;margin-bottom:3px}.hr-week .rest-day .tm{display:none}.hr-week .ck{grid-column:1}.hr-week output{grid-column:2;grid-row:1}}
  @media(prefers-reduced-motion:reduce){.hr *{transition:none!important}}`;

  function create(opt){
    const {store,me,canManage}=opt,toast=opt.toast||(()=>{}),nowFn=opt.now||(()=>new Date());
    if(!document.getElementById("hrCss")){const s=document.createElement("style");s.id="hrCss";s.textContent=CSS;document.head.appendChild(s)}
    const now=()=>bogota(nowFn());
    const st={tab:"hoy",kind:"quincena",anchor:now().date,person:null,data:null,range:null,setFor:""};
    let root=null,homeEl=null,busy=false,timer=null,seq=0;
    const first=n=>String(n||"").trim().split(/\s+/).slice(0,2).join(" ");
    const longDate=s=>`${DAYS[dow(s)]} ${+s.slice(8)} de ${MONTHS[+s.slice(5,7)-1]}`;
    const entry=(pid,date)=>st.data.entries.find(e=>e.profile_id===pid&&e.work_date===date);
    const personOf=pid=>st.data.people.find(p=>p.id===pid);
    function daysOf(pid){
      const t=now(),out=[],since=personOf(pid)?.first_day;
      for(let d=st.range.from;d<=st.range.to;d=add(d,1))out.push(calcDay({entry:entry(pid,d),date:d,schedule:scheduleFor(st.data.schedules,pid,d),today:t.date,nowTime:t.time,since}));
      return out;
    }
    // Siempre se cargan también el día de hoy y el de la persona, aunque esté viendo otra quincena
    async function load(){
      const mine=++seq,t=now().date,p=period(st.kind,st.anchor);
      const from=p.from<t?p.from:t,to=p.to>t?p.to:t,data=await store.load(from,to);
      if(mine!==seq)return;st.range=p;st.data=data;
    }
    function fail(e){return /horario_|schema cache|does not exist|PGRST202/i.test(`${e?.code||""} ${e?.message||""}`)&&/PGRST202|42883|schema cache|does not exist/i.test(`${e?.code||""} ${e?.message||""}`)?"Falta activar esta sección en la base de datos.":(e?.message||"No se pudo conectar. Intenta otra vez.")}
    async function refresh(){try{await load();draw()}catch(e){if(root)root.innerHTML=`<div class="hr"><div class="hr-card"><strong>${esc(fail(e))}</strong><p class="hr-note">Revisa el internet y vuelve a intentar.</p><button class="hr-btn" data-a="retry">Reintentar</button></div></div>`;if(homeEl)homeEl.innerHTML=""}}

    function stepsToday(){
      const t=now(),e=entry(me,t.date)||{},plan=holiday(t.date)?null:scheduleFor(st.data.schedules,me,t.date).days[dow(t.date)];
      const skip=plan&&plan.length===2&&!e.lunch_out;
      let next=null;
      if(!e.clock_out)next=!e.clock_in?"clock_in":!e.lunch_out?(skip?"clock_out":"lunch_out"):!e.lunch_in?"lunch_in":"clock_out";
      return {e,plan,skip,next,t};
    }
    function hoy(){
      const {e,plan,skip,next,t}=stepsToday(),step=STEPS.find(s=>s[0]===next),hol=holiday(t.date);
      const r=calcDay({entry:entry(me,t.date),date:t.date,schedule:scheduleFor(st.data.schedules,me,t.date),today:t.date,nowTime:t.time,since:t.date});
      const planAt={clock_in:plan?.[0],lunch_out:plan?.length===4?plan[1]:null,lunch_in:plan?.length===4?plan[2]:null,clock_out:plan?.[plan.length-1]};
      const off=e.day_type&&e.day_type!=="normal";
      const days=daysOf(me),s=sum(days),forgot=days.filter(d=>d.status==="bad"||d.status==="none").slice(-1)[0];
      return `${forgot?`<div class="hr-warn"><span>⏰ ${forgot.status==="none"?"No tienes marcas":"Te faltó una marca"} el ${esc(longDate(forgot.date).toLowerCase())}.</span><button class="hr-btn" data-a="edit" data-d="${forgot.date}" data-p="${me}">Completar</button></div>`:""}
      <div class="hr-card hr-day"><div class="hr-now"><time id="hrClock">${clock(t.time)}</time><p>${longDate(t.date)}${hol?` · Festivo: ${esc(hol)}`:""}</p>
        ${off?`<div class="hr-done">Hoy tienes ${TYPES[e.day_type].toLowerCase()}</div>`:step?`<button class="hr-go" data-a="mark" data-k="${step[0]}">${step[3]}</button>${next==="lunch_out"?'<button class="hr-link" data-a="mark" data-k="clock_out">Me voy sin salir a almorzar</button>':""}`:`<div class="hr-done">✅ Jornada completa<br>${dur(r.worked)}${r.extra?` · ${dur(r.extra)} extra`:r.missing?` · faltaron ${dur(r.missing)}`:""}</div>`}
      </div><ol class="hr-steps">${STEPS.filter(x=>!(skip&&x[0].startsWith("lunch"))).map(x=>`<li class="${e[x[0]]?"done":x[0]===next&&!off?"next":""}"><span aria-hidden="true">${x[2]}</span><div>${x[1]}${planAt[x[0]]?`<br><small>Horario: ${clock(planAt[x[0]])}</small>`:""}</div><b>${e[x[0]]?clock(e[x[0]]):"—"}</b></li>`).join("")}</ol></div>
      <div class="hr-card"><div class="hr-bar"><h3>Mis horas, ${esc(st.range.label)}</h3><button class="hr-btn hr-sp" data-a="tab" data-t="mias">Ver día por día</button></div>${nums(s)}</div>`;
    }
    function nums(s){return `<div class="hr-nums"><div><span>Trabajadas</span><strong>${dur(s.worked)}</strong></div><div><span>Extras</span><strong class="${s.extra?"pos":""}">${dur(s.extra)}</strong></div><div><span>Faltantes</span><strong class="${s.missing?"neg":""}">${dur(s.missing)}</strong></div>${s.special?`<div><span>Domingo o festivo</span><strong class="spe">${dur(s.special)}</strong></div>`:""}<div><span>Balance</span><strong class="${s.balance>0?"pos":s.balance<0?"neg":""}">${bal(s.balance)}</strong></div></div>`}
    const bal=b=>b?`${b>0?"+":"−"} ${dur(b)}`:"Al día";
    function bar(title,extra=""){return `<div class="hr-bar">${title}<div class="hr-seg" role="group" aria-label="Período">${[["semana","Semana"],["quincena","Quincena"],["mes","Mes"]].map(([k,n])=>`<button data-a="kind" data-k="${k}" class="${st.kind===k?"on":""}" aria-pressed="${st.kind===k}">${n}</button>`).join("")}</div><div class="hr-step"><button data-a="prev" aria-label="Período anterior">‹</button><span>${esc(st.range.label)}</span><button data-a="next" aria-label="Período siguiente" ${st.range.to>=now().date?"disabled":""}>›</button></div>${extra}</div>`}
    function result(d){
      const rv=d.entry?.review==="pending"?' <span class="hr-tag y">Por revisar</span>':"";
      if(d.status==="off")return `<span class="hr-tag">${TYPES[d.entry.day_type]}</span>`;
      if(d.status==="none")return `<span class="hr-tag r">Sin marcas · −${dur(d.missing)}</span>`;
      if(d.status==="bad")return `<span class="hr-tag y">Falta una marca</span>${rv}`;
      if(d.status==="live")return '<span class="hr-tag g">En curso</span>'+rv;
      if(d.status==="rest"||d.status==="future")return d.holiday?`Festivo: ${esc(d.holiday)}`:d.status==="rest"&&!d.expected?"Descanso":"";
      return (d.special?`<span class="hr-tag p">${d.holiday?"Festivo":"Domingo"} · ${dur(d.special)}</span>`:d.extra?`<span class="hr-tag g">+${dur(d.extra)} extra</span>`:d.missing?`<span class="hr-tag r">−${dur(d.missing)}</span>`:'<span class="hr-tag">A tiempo</span>')+rv;
    }
    function dayTable(pid){
      const t=now().date,days=daysOf(pid).filter(d=>d.date<=t);
      return `<div class="hr-scroll"><table><thead><tr><th>Día</th><th>Entrada</th><th>Almuerzo</th><th>Regreso</th><th>Salida</th><th class="n">Trabajó</th><th>Resultado</th><th></th></tr></thead><tbody>${days.map(d=>{const e=d.entry||{};return `<tr class="${d.status==="rest"?"rest":""}"><td>${DSHORT[dow(d.date)]} ${+d.date.slice(8)}</td>${STEPS.map(s=>`<td>${clock(e[s[0]])}</td>`).join("")}<td class="n">${d.worked?dur(d.worked):"—"}</td><td${e.note?` title="${esc(e.note)}"`:""}>${result(d)}${e.note?`<br><small class="mut">${esc(e.note)}</small>`:""}</td><td class="n">${canManage&&e.review==="pending"?`<button class="hr-btn m" data-a="approve" data-id="${esc(e.id)}">Aprobar</button> `:""}<button class="hr-btn" data-a="edit" data-d="${d.date}" data-p="${esc(pid)}">Corregir</button></td></tr>`}).join("")}</tbody></table></div>`;
    }
    function mias(){return `<div class="hr-card">${bar("")}${nums(sum(daysOf(me)))}</div><div class="hr-card">${dayTable(me)}</div>`}
    function equipo(){
      const t=now();
      if(st.person&&personOf(st.person)){const p=personOf(st.person);return `<div class="hr-card">${bar(`<button class="hr-btn" data-a="back">← Equipo</button><h3>${esc(p.name)}</h3>`)}${nums(sum(daysOf(p.id)))}</div><div class="hr-card">${dayTable(p.id)}</div>`}
      const cards=st.data.people.map(p=>{const e=entry(p.id,t.date)||{},[c,x]=e.day_type&&e.day_type!=="normal"?["b",TYPES[e.day_type]]:e.clock_out?["","Salió "+clock(e.clock_out)]:e.lunch_out&&!e.lunch_in?["y","Almorzando desde "+clock(e.lunch_out)]:e.clock_in?["g","Trabajando desde "+clock(e.lunch_in||e.clock_in)]:["","Sin marcar hoy"];return `<div><i class="hr-dot ${c}"></i><div><strong>${esc(first(p.name))}</strong><small>${x}</small></div></div>`}).join("");
      const rows=st.data.people.map(p=>[p,sum(daysOf(p.id))]);
      return `<div class="hr-card"><div class="hr-bar"><h3>Ahora mismo</h3></div><div class="hr-team">${cards}</div></div>
      <div class="hr-card">${bar("<h3>Horas del equipo</h3>",'<button class="hr-btn hr-sp" data-a="csv">Descargar para Excel</button>')}
      <div class="hr-scroll"><table><thead><tr><th>Persona</th><th class="n">Trabajadas</th><th class="n">Extras</th><th class="n">Faltantes</th><th class="n">Dom. o festivo</th><th class="n">Balance</th><th>Pendiente</th></tr></thead><tbody>${rows.map(([p,s])=>`<tr class="click" data-a="person" data-p="${esc(p.id)}"><td><button class="hr-link" style="padding:0;text-align:left" data-a="person" data-p="${esc(p.id)}">${esc(p.name)}</button></td><td class="n">${s.worked?dur(s.worked):"—"}</td><td class="n ${s.extra?"pos":"mut"}">${s.extra?dur(s.extra):"—"}</td><td class="n ${s.missing?"neg":"mut"}">${s.missing?dur(s.missing):"—"}</td><td class="n ${s.special?"spe":"mut"}">${s.special?dur(s.special):"—"}</td><td class="n ${s.balance>0?"pos":s.balance<0?"neg":"mut"}"><strong>${s.worked||s.missing?bal(s.balance):"—"}</strong></td><td>${s.review?`<span class="hr-tag y">${s.review} por revisar</span> `:""}${s.bad?`<span class="hr-tag y">${s.bad} sin completar</span>`:""}</td></tr>`).join("")}</tbody></table></div>
      <p class="hr-note">Balance es extras menos faltantes. Domingos y festivos van aparte. Los días sin completar no suman hasta que se corrijan.</p></div>`;
    }
    function ajustes(){
      const t=now().date,own=st.setFor?st.data.schedules.filter(s=>s.profile_id===st.setFor&&s.valid_from<=t).sort((a,b)=>b.valid_from.localeCompare(a.valid_from))[0]:null;
      const s=scheduleFor(st.data.schedules,st.setFor||null,t);
      return `<form class="hr-card" data-f="schedule"><div class="hr-bar"><h3>Horario de trabajo</h3></div>
      <div class="hr-set"><label>¿Para quién?<select name="who" data-a="setfor"><option value="">Todo el equipo</option>${st.data.people.map(p=>`<option value="${esc(p.id)}" ${p.id===st.setFor?"selected":""}>${esc(p.name)}</option>`).join("")}</select></label>
      <label>Minutos de gracia<input name="tol" type="number" min="0" max="60" value="${s.tolerance_min??10}" required></label><label>Rige desde<input name="from" type="date" value="${t}" required></label></div>
      ${st.setFor?`<p class="hr-note">${own&&own.days?"Tiene un horario propio.":"Usa el horario del equipo. Si guardas aquí, queda con uno propio."}</p>`:""}
      <div class="hr-week"><div class="h"><span>Día</span><span>Entrada</span><span>Sale a almorzar</span><span>Regresa</span><span>Salida</span><span></span></div>${[1,2,3,4,5,6,0].map(d=>{const v=s.days[d],x=!v?["","","",""]:v.length===4?v:[v[0],"","",v[1]];return `<div data-day="${d}"><label class="ck"><input type="checkbox" ${v?"checked":""}>${DAYS[d]}</label>${x.map((h,i)=>`<label class="tm"><span>${["Entrada","Sale a almorzar","Regresa","Salida"][i]}</span><input type="time" aria-label="${DAYS[d]}: ${["entrada","sale a almorzar","regresa","salida"][i]}" value="${h}" ${v?"":"disabled"}></label>`).join("")}<output>${v?dur(span(v)):"Libre"}</output></div>`}).join("")}</div>
      <p class="hr-note" style="margin-top:0">Si un día no hay almuerzo, deja esas dos casillas vacías. Los minutos de gracia son la diferencia que no cuenta ni como extra ni como faltante.</p>
      <div class="hr-bar" style="margin:16px 0 0"><strong id="hrWeekTotal"></strong><div class="hr-sp" style="display:flex;gap:8px;flex-wrap:wrap">${st.setFor&&own&&own.days?'<button type="button" class="hr-btn" data-a="dropown">Volver al horario del equipo</button>':""}<button class="hr-btn m">Guardar horario</button></div></div><div class="hr-err" role="alert" hidden></div></form>`;
    }
    function draw(){
      if(!st.data)return;drawHome();if(!root)return;
      const tabs=[["hoy","Marcar"],["mias","Mis horas"],...(canManage?[["equipo","Equipo"],["ajustes","Jornada"]]:[])];
      root.innerHTML=`<div class="hr"><div class="hr-tabs" role="group" aria-label="Secciones">${tabs.map(([k,n])=>`<button data-a="tab" data-t="${k}" class="${st.tab===k?"on":""}" aria-pressed="${st.tab===k}">${n}</button>`).join("")}</div>${({hoy,mias,equipo,ajustes})[st.tab]()}</div>`;
      if(st.tab==="ajustes")weekTotal();
    }
    function drawHome(){
      if(!homeEl||!st.data)return;const {e,next,t}=stepsToday(),step=STEPS.find(s=>s[0]===next);
      if(!step||(e.day_type&&e.day_type!=="normal")||(next==="clock_in"&&(holiday(t.date)||!scheduleFor(st.data.schedules,me,t.date).days[dow(t.date)]))){homeEl.innerHTML="";return}
      const prev=[...STEPS].reverse().find(s=>e[s[0]]);
      homeEl.innerHTML=`<div class="hr"><div class="hr-home"><span aria-hidden="true">🕐</span><div><strong>Tu horario de hoy</strong><br><span class="mut">${prev?`${prev[1]}: ${clock(e[prev[0]])}`:"Todavía no has marcado"}</span></div><button class="hr-btn m" data-a="mark" data-k="${step[0]}">${step[3]}</button></div></div>`;
    }
    function readWeek(form){const days={};let err="";form.querySelectorAll("[data-day]").forEach(r=>{if(!r.querySelector("[type=checkbox]").checked)return;const v=[...r.querySelectorAll("[type=time]")].map(i=>i.value),n=DAYS[r.dataset.day];
      if(!v[0]||!v[3])return err=err||`${n}: falta la entrada o la salida.`;if(!v[1]!==!v[2])return err=err||`${n}: llena las dos horas del almuerzo o deja ambas vacías.`;
      const x=v[1]?v:[v[0],v[3]];if(x.some((h,i)=>i&&h<=x[i-1]))return err=err||`${n}: las horas no están en orden.`;days[r.dataset.day]=x});
      if(!err&&!Object.keys(days).length)err="Marca al menos un día de trabajo.";return {days,err}}
    function weekTotal(){const f=root.querySelector('[data-f="schedule"]');if(!f)return;const {days,err}=readWeek(f);f.querySelectorAll("[data-day]").forEach(r=>{const on=r.querySelector("[type=checkbox]").checked;r.querySelectorAll("[type=time]").forEach(i=>i.disabled=!on);r.classList.toggle("rest-day",!on);r.querySelector("output").textContent=!on?"Libre":days[r.dataset.day]?dur(span(days[r.dataset.day])):""});f.querySelector("#hrWeekTotal").textContent=err?"":`Total de la semana: ${dur(Object.values(days).reduce((a,d)=>a+span(d),0))}`}
    function csv(){
      const h=m=>(m/60).toFixed(2).replace(".",","),q=v=>{v=String(v??"");if(/^[=+\-@]/.test(v))v="'"+v;return `"${v.replace(/"/g,'""')}"`},L=[["Persona","Fecha","Entrada","Salida almuerzo","Regreso","Salida","Horas trabajadas","Extras","Faltantes","Domingo o festivo","Tipo de día","Estado","Nota"]];
      st.data.people.forEach(p=>daysOf(p.id).filter(d=>d.entry||d.status==="none").forEach(d=>{const e=d.entry||{};L.push([p.name,d.date,...STEPS.map(s=>(e[s[0]]||"").slice(0,5)),h(d.worked),h(d.extra),h(d.missing),h(d.special),TYPES[e.day_type||"normal"],d.status==="bad"?"Falta una marca":d.status==="none"?"Sin marcas":d.status==="live"?"En curso":e.review==="pending"?"Por revisar":"Listo",e.note||""])}));
      const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+L.map(r=>r.map(q).join(";")).join("\r\n")],{type:"text/csv"}));a.download=`Horario ${st.range.from} a ${st.range.to}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }
    function editDay(pid,date){
      const e=entry(pid,date)||{},m=document.createElement("div"),old=document.activeElement;m.className="hr-modal";
      m.innerHTML=`<form role="dialog" aria-modal="true" aria-labelledby="hrEd"><h3 id="hrEd">${longDate(date)}</h3><p>${pid===me?"":esc(personOf(pid)?.name)+". "}${canManage?"Queda guardado quién hizo el cambio.":"El cambio queda por revisar hasta que lo aprueben."}</p><div class="hr-f">
      ${canManage?`<label class="w">Tipo de día<select name="day_type">${Object.entries(TYPES).map(([k,n])=>`<option value="${k}" ${k===(e.day_type||"normal")?"selected":""}>${n}</option>`).join("")}</select></label>`:""}
      ${STEPS.map(s=>`<label class="t">${s[1]}<input type="time" name="${s[0]}" value="${(e[s[0]]||"").slice(0,5)}"></label>`).join("")}
      <label class="w">¿Qué pasó?<input name="note" maxlength="200" value="${esc(e.note||"")}" placeholder="Ej. Se me olvidó marcar la salida" ${canManage?"":"required"}></label></div><div class="hr-err" role="alert" hidden></div><div class="hr-acts"><button type="button" class="hr-btn" data-x>Cancelar</button><button class="hr-btn m">Guardar</button></div></form>`;
      document.body.appendChild(m);const f=m.firstChild,close=()=>{m.remove();old?.focus?.()},err=t=>{const x=f.querySelector(".hr-err");x.textContent=t;x.hidden=false};
      const sync=()=>f.querySelectorAll(".t").forEach(l=>l.hidden=!!f.day_type&&f.day_type.value!=="normal");sync();f.day_type?.addEventListener("change",sync);
      f.querySelectorAll(".t").forEach(l=>l.style.display="");
      m.addEventListener("keydown",ev=>{if(ev.key==="Escape")close()});f.querySelector("[data-x]").onclick=close;f.querySelector("input,select").focus();
      f.onsubmit=async ev=>{ev.preventDefault();const p={profile_id:pid,work_date:date,day_type:f.day_type?.value||e.day_type||"normal",note:f.note.value.trim()};STEPS.forEach(s=>p[s[0]]=p.day_type==="normal"?f[s[0]].value||null:null);
        const v=STEPS.map(s=>p[s[0]]).filter(Boolean),t=now();
        if(p.day_type==="normal"){if(!p.clock_in&&v.length)return err("Falta la hora de entrada.");if(!v.length&&!e.id)return err("Escribe al menos la hora de entrada.");if(p.lunch_in&&!p.lunch_out)return err("Falta la salida a almorzar.");if(p.clock_out&&p.lunch_out&&!p.lunch_in)return err("Falta el regreso del almuerzo.");if(v.some((h,i)=>i&&h<=v[i-1]))return err("Las horas no están en orden.");if(date===t.date&&v.some(h=>h>t.time))return err("Esa hora todavía no ha llegado.")}
        const b=f.querySelector(".hr-btn.m");b.disabled=true;try{await store.saveDay(p);close();toast(canManage?"✓ Día corregido":"✓ Guardado, queda por revisar");await refresh()}catch(x){b.disabled=false;err(fail(x))}};
    }
    async function run(fn,ok){if(busy)return;busy=true;try{await fn();if(ok)toast(ok);await refresh()}catch(e){toast(fail(e))}finally{busy=false;(root||homeEl)?.querySelectorAll?.(".hr-go,.hr-home .hr-btn").forEach(b=>b.disabled=false)}}
    async function click(ev){
      const b=ev.target.closest("[data-a]");if(!b)return;const a=b.dataset.a,x=b.dataset;
      if(a==="mark"){b.disabled=true;const s=STEPS.find(q=>q[0]===x.k);return run(()=>store.mark(x.k),`✓ ${s[1]}: hora guardada`)}
      if(a==="retry")return refresh();
      if(a==="tab"){st.tab=x.t;st.person=null;return draw()}
      if(a==="kind"){st.kind=x.k;return refresh()}
      if(a==="prev"){st.anchor=add(st.range.from,-1);return refresh()}
      if(a==="next"){const n=add(st.range.to,1),t=now().date;st.anchor=n>t?t:n;return refresh()}
      if(a==="person"){st.person=x.p;return draw()}
      if(a==="back"){st.person=null;return draw()}
      if(a==="edit")return editDay(x.p,x.d);
      if(a==="approve")return run(()=>store.approve(x.id),"✓ Corrección aprobada");
      if(a==="csv")return csv();
      if(a==="dropown")return run(()=>store.saveSchedule({profile_id:st.setFor,valid_from:now().date,days:null,tolerance_min:10}),"✓ Ahora usa el horario del equipo");
    }
    function change(ev){if(ev.target.dataset.a==="setfor"){st.setFor=ev.target.value;return draw()}if(ev.target.closest("[data-day]"))weekTotal()}
    function submit(ev){if(ev.target.dataset.f!=="schedule")return;ev.preventDefault();const f=ev.target,{days,err}=readWeek(f),box=f.querySelector(".hr-err");box.hidden=!err;box.textContent=err;if(err)return;run(()=>store.saveSchedule({profile_id:st.setFor||null,valid_from:f.from.value,days,tolerance_min:+f.tol.value}),"✓ Horario guardado")}
    function tick(){const c=root&&root.querySelector("#hrClock");if(c)c.textContent=clock(now().time)}
    return {
      async view(el){if(root!==el){root=el;el.addEventListener("click",click);el.addEventListener("change",change);el.addEventListener("submit",submit);clearInterval(timer);timer=setInterval(tick,10000)}st.anchor=now().date;st.person=null;if(!st.data)el.innerHTML='<div class="hr"><div class="hr-card">Cargando…</div></div>';await refresh()},
      async home(el){if(homeEl!==el){homeEl=el;el.addEventListener("click",click)}await refresh()},refresh,go(tab){st.tab=tab;draw()}
    };
  }

  // Conexión con la base de datos: todo pasa por funciones que revisan los permisos y usan la hora del servidor
  function supabaseStore(db){const call=async(fn,args)=>{const {data,error}=await db.rpc(fn,args);if(error)throw error;return data};return {
    load:(a,b)=>call("horario_datos",{p_desde:a,p_hasta:b}),mark:k=>call("horario_marcar",{p_tipo:k}),saveDay:p=>call("horario_corregir",{p}),approve:id=>call("horario_aprobar",{p_id:id}),saveSchedule:p=>call("horario_guardar_jornada",{p})}}
  window.TecniHorario={create,supabaseStore,_:{calcDay,sum,scheduleFor,holidays,period,DEFAULT}};
})();
