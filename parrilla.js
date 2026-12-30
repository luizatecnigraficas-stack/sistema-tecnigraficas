/* Tecnigráficas · Parrilla de contenido mensual (redes sociales).
   Uso: TecniParrilla.init(clienteSupabase, {toast: fn})  y  TecniParrilla.open() al entrar a la vista.
   Guarda en la tabla "content_posts" (ver parrilla.sql). */
(function(){
  var db=null,toast=function(t){alert(t)},posts=[],month=null,mode=null,filter='',ready=false,ticket=0;
  var THEMES={'Recién salido':'#ffd9ec','Don Fer te explica':'#d9f3fc','Así se hace':'#e6e9f0','La familia':'#fff3a8','Pídelo ya':'#e7dcff'};
  var FORMATS=['Carrusel','Reel','Imagen','Historia'];
  var STATUS={todo:['Por hacer','#edf0f5','#596070'],photo:['Falta foto','#ffeaea','#a92f2f'],design:['En diseño','#fff3dc','#7a4b00'],ready:['Lista','#e7f6fb','#00708f'],published:['Publicada','#e7f7ef','#13734f']};
  var MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  var DAYS=['lun','mar','mié','jue','vie','sáb','dom'];
  var css='.pcm-bar{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin-bottom:12px}.pcm-bar h3{margin:0;font-size:18px;min-width:170px;text-align:center}.pcm-sp{flex:1}'+
  '.pcm-nav{width:44px;height:44px;border:1px solid var(--line);background:#fff;border-radius:12px;font-size:18px;font-weight:800;cursor:pointer}'+
  '.pcm-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border:1px solid var(--line);border-radius:16px;overflow:hidden;background:#fff}'+
  '.pcm-dh{background:#262934;color:#fff;font-size:11px;font-weight:800;text-transform:uppercase;padding:9px 10px}'+
  '.pcm-day{min-height:118px;border-top:1px solid var(--line);border-right:1px solid var(--line);padding:6px;display:flex;flex-direction:column;gap:5px}.pcm-day:nth-child(7n){border-right:0}.pcm-day.out{background:#f7f8fb}'+
  '.pcm-top{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:800;color:var(--muted)}.pcm-top .n{display:inline-grid;place-items:center;min-width:24px;height:24px;border-radius:999px}.pcm-day.today .n{background:var(--magenta);color:#fff}'+
  '.pcm-add{border:0;background:transparent;color:var(--muted);font-size:18px;line-height:1;width:28px;height:28px;border-radius:8px;cursor:pointer}.pcm-add:hover,.pcm-add:focus{background:#edf0f5;color:var(--ink)}'+
  '.pcm-post{border:0;border-radius:10px;padding:7px 8px;text-align:left;cursor:pointer;color:var(--ink);font-size:12px;line-height:1.25;font-weight:700;display:block;width:100%;overflow-wrap:anywhere}.pcm-post small{display:block;font-size:10.5px;font-weight:700;margin-bottom:3px}.pcm-post .pcm-st{margin-top:5px}.pcm-post:hover{outline:2px solid var(--ink)}'+
  '.pcm-st{display:inline-block;border-radius:999px;padding:3px 8px;font-size:10.5px;font-weight:800}.pcm-theme{display:inline-block;border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:800}.pcm-idea{color:var(--muted);font-style:italic}'+
  '.pcm-list{display:grid;gap:9px}.pcm-row{display:grid;grid-template-columns:86px minmax(0,1fr) auto;gap:12px;align-items:center;background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px 14px}'+
  '.pcm-date{font-weight:900;font-size:14px;text-transform:capitalize}.pcm-main{border:0;background:transparent;text-align:left;cursor:pointer;padding:0;color:var(--ink);min-width:0}.pcm-main strong{display:block;font-size:14px;margin-bottom:5px;overflow-wrap:anywhere}.pcm-meta{display:flex;gap:7px;flex-wrap:wrap;align-items:center;font-size:12px;color:var(--muted)}'+
  '.pcm-sel{border:0;border-radius:999px;padding:9px 12px;font-size:12px;font-weight:800;cursor:pointer;min-height:40px}'+
  '.pcm-msg{background:#fff;border:1px solid var(--line);border-radius:14px;padding:30px;text-align:center;color:var(--muted)}'+
  '@media(max-width:760px){.pcm-row{grid-template-columns:1fr auto}.pcm-main{grid-column:1/-1;grid-row:2}.pcm-sp{display:none}.pcm-bar h3{flex:1;min-width:0;font-size:16px}.pcm-bar .btn{flex:1;min-height:44px}#pcmNew{justify-content:center;text-align:center}}@media(max-width:520px){body:has(#view-parrilla.active) #topNewQuote{display:none}}';
  function q(id){return document.getElementById(id)}
  function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function pad(n){return(n<10?'0':'')+n}
  function iso(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
  function parse(s){var p=s.split('-');return new Date(+p[0],p[1]-1,+p[2],12)}
  function shift(k){month=new Date(month.getFullYear(),month.getMonth()+k,1,12);load()}
  function st(s){return STATUS[s]||STATUS.todo}
  function pill(s){var x=st(s);return '<span class="pcm-st" style="background:'+x[1]+';color:'+x[2]+'">'+x[0]+'</span>'}
  function title(p){return p.title?esc(p.title):'<span class="pcm-idea">Falta la idea</span>'}
  function options(list,val){return list.map(function(o){var v=Array.isArray(o)?o[0]:o,l=Array.isArray(o)?o[1]:o;return '<option value="'+esc(v)+'"'+(v===val?' selected':'')+'>'+esc(l)+'</option>'}).join('')}
  function statusOptions(v){return options(Object.keys(STATUS).map(function(k){return[k,STATUS[k][0]]}),v)}
  function build(){
    if(ready)return;ready=true;
    var s=document.createElement('style');s.id='pcm-css';s.textContent=css;document.head.appendChild(s);
    q('view-parrilla').innerHTML='<div class="view-head"><div><h2>Parrilla de contenido mensual</h2><p>Qué se publica en redes, qué día y en qué va cada pieza.</p></div><button class="btn primary" id="pcmNew" type="button">+ Nueva publicación</button></div>'+
      '<div class="pcm-bar"><button class="pcm-nav" id="pcmPrev" type="button" aria-label="Mes anterior">‹</button><h3 id="pcmMonth" aria-live="polite"></h3><button class="pcm-nav" id="pcmNext" type="button" aria-label="Mes siguiente">›</button><button class="btn secondary" id="pcmToday" type="button">Este mes</button><span class="pcm-sp"></span><button class="btn secondary" id="pcmMode" type="button"></button></div>'+
      '<div class="pchips" id="pcmChips"></div><div id="pcmBody"></div>';
    var m=document.createElement('div');m.className='modal-backdrop hidden';m.id='pcmModal';
    m.innerHTML='<form class="modal" id="pcmForm" style="width:min(760px,100%)" autocomplete="off"><div class="modal-head"><h3 id="pcmTitle"></h3><button type="button" class="modal-close" id="pcmX" aria-label="Cerrar">×</button></div><div class="form-grid">'+
      '<div class="field"><label for="pcmDate">Fecha *</label><input id="pcmDate" type="date" required></div><div class="field"><label for="pcmStatus">Estado</label><select id="pcmStatus"></select></div>'+
      '<div class="field full"><label for="pcmName">Publicación</label><input id="pcmName" maxlength="200" placeholder="Ej. Cajas que se ven antes de abrirse"></div>'+
      '<div class="field"><label for="pcmTheme">Tema</label><select id="pcmTheme"></select></div><div class="field"><label for="pcmFormat">Formato</label><select id="pcmFormat"></select></div>'+
      '<div class="field"><label for="pcmResp">Responsable</label><input id="pcmResp" maxlength="80"></div><div class="field"><label for="pcmKey">Palabra clave para WhatsApp</label><input id="pcmKey" maxlength="40" placeholder="Ej. CAJAS"></div>'+
      '<div class="field full"><label for="pcmNeeds">Qué se necesita</label><input id="pcmNeeds" maxlength="500" placeholder="Fotos, clips, permiso del cliente…"></div>'+
      '<div class="field full"><label for="pcmCopy">Texto del post</label><textarea id="pcmCopy" rows="6"></textarea></div>'+
      '<div class="field full"><label for="pcmUrl">Enlace a la pieza</label><input id="pcmUrl" type="url" placeholder="https://"></div></div>'+
      '<div class="modal-actions"><button type="button" class="btn danger" id="pcmDel">Eliminar</button><button type="button" class="btn secondary" id="pcmCopyBtn">Copiar texto</button><button type="submit" class="btn primary" id="pcmSave">Guardar</button></div></form>';
    document.body.appendChild(m);
    q('pcmPrev').onclick=function(){shift(-1)};q('pcmNext').onclick=function(){shift(1)};q('pcmToday').onclick=function(){month=new Date();load()};
    q('pcmMode').onclick=function(){mode=mode==='cal'?'list':'cal';render()};
    q('pcmNew').onclick=function(){edit(null)};q('pcmX').onclick=close;q('pcmForm').onsubmit=save;q('pcmDel').onclick=remove;
    q('pcmCopyBtn').onclick=function(){var t=q('pcmCopy').value;if(!t.trim())return toast('Todavía no hay texto para copiar');navigator.clipboard.writeText(t).then(function(){toast('Texto copiado')},function(){q('pcmCopy').select()})};
    q('view-parrilla').addEventListener('click',function(e){var b=e.target.closest('[data-post],[data-add],[data-f]');if(!b)return;
      if(b.dataset.post)edit(posts.find(function(p){return p.id===b.dataset.post}));else if(b.dataset.add)edit(null,b.dataset.add);else{filter=b.dataset.f;render()}});
    q('view-parrilla').addEventListener('change',function(e){if(e.target.dataset.st)setStatus(e.target.dataset.st,e.target.value)});
  }
  async function load(){
    var mine=++ticket,y=month.getFullYear(),m=month.getMonth();q('pcmMonth').textContent=MONTHS[m].charAt(0).toUpperCase()+MONTHS[m].slice(1)+' '+y;
    posts=[];q('pcmChips').innerHTML='';q('pcmBody').innerHTML='<div class="pcm-msg">Cargando…</div>';
    try{
      var r=await db.from('content_posts').select('*').gte('publish_date',iso(new Date(y,m,1,12))).lte('publish_date',iso(new Date(y,m+1,0,12))).order('publish_date').order('created_at');
      if(mine!==ticket)return;if(r.error)throw r.error;posts=r.data||[];render();
    }catch(err){if(mine!==ticket)return;q('pcmBody').innerHTML='<div class="pcm-msg">No se pudo cargar la parrilla: '+esc(err.message||err)+'</div>'}
  }
  function render(){
    q('pcmMode').textContent=mode==='cal'?'Ver como lista':'Ver como calendario';
    var n={};posts.forEach(function(p){n[p.status]=(n[p.status]||0)+1});
    q('pcmChips').innerHTML=[['','Todas',posts.length]].concat(Object.keys(STATUS).map(function(k){return[k,STATUS[k][0],n[k]||0]})).map(function(c){return '<button type="button" class="pchip'+(filter===c[0]?' on':'')+'" data-f="'+c[0]+'" aria-pressed="'+(filter===c[0])+'">'+c[1]+' <b>'+c[2]+'</b></button>'}).join('');
    var shown=posts.filter(function(p){return !filter||p.status===filter});
    q('pcmBody').innerHTML=mode==='cal'?calendar(shown):list(shown);
  }
  function calendar(shown){
    var y=month.getFullYear(),m=month.getMonth(),lead=(new Date(y,m,1,12).getDay()+6)%7,days=new Date(y,m+1,0,12).getDate(),cells=Math.ceil((lead+days)/7)*7,today=iso(new Date());
    var h=DAYS.map(function(d){return '<div class="pcm-dh">'+d+'</div>'}).join('');
    for(var i=0;i<cells;i++){var d=i-lead+1;if(d<1||d>days){h+='<div class="pcm-day out"></div>';continue}
      var key=iso(new Date(y,m,d,12));
      h+='<div class="pcm-day'+(key===today?' today':'')+'"><div class="pcm-top"><span class="n">'+d+'</span><button type="button" class="pcm-add" data-add="'+key+'" aria-label="Agregar publicación el '+d+'">+</button></div>'+
        shown.filter(function(p){return p.publish_date===key}).map(function(p){return '<button type="button" class="pcm-post" data-post="'+esc(p.id)+'" style="background:'+(THEMES[p.theme]||'#edf0f5')+'"><small>'+esc([p.theme,p.format].filter(Boolean).join(' · '))+'</small>'+title(p)+'<br>'+pill(p.status)+'</button>'}).join('')+'</div>'}
    return '<div class="pcm-cal">'+h+'</div>';
  }
  function list(shown){
    if(!shown.length)return '<div class="pcm-msg">'+(posts.length?'No hay publicaciones en ese estado.':'Este mes todavía no tiene publicaciones.')+'</div>';
    return '<div class="pcm-list">'+shown.map(function(p){var d=parse(p.publish_date),x=st(p.status);
      return '<div class="pcm-row"><div class="pcm-date">'+DAYS[(d.getDay()+6)%7]+' '+d.getDate()+'</div><button type="button" class="pcm-main" data-post="'+esc(p.id)+'"><strong>'+title(p)+'</strong><span class="pcm-meta">'+(p.theme?'<span class="pcm-theme" style="color:var(--ink);background:'+(THEMES[p.theme]||'#edf0f5')+'">'+esc(p.theme)+'</span>':'')+[p.format,p.responsible,p.needs].filter(Boolean).map(function(t){return '<span>'+esc(t)+'</span>'}).join('<span>·</span>')+'</span></button>'+
        '<select class="pcm-sel" data-st="'+esc(p.id)+'" aria-label="Estado" style="background:'+x[1]+';color:'+x[2]+'">'+statusOptions(p.status)+'</select></div>'}).join('')+'</div>';
  }
  var current=null;
  function edit(p,date){
    current=p||null;p=p||{status:'todo'};
    var now=new Date(),same=now.getMonth()===month.getMonth()&&now.getFullYear()===month.getFullYear();
    q('pcmTitle').textContent=current?'Editar publicación':'Nueva publicación';
    q('pcmStatus').innerHTML=statusOptions(p.status);
    q('pcmTheme').innerHTML=options([['','Sin tema']].concat(Object.keys(THEMES)),p.theme||'');q('pcmFormat').innerHTML=options([['','Sin formato']].concat(FORMATS),p.format||'');
    q('pcmDate').value=p.publish_date||date||iso(same?now:new Date(month.getFullYear(),month.getMonth(),1,12));
    q('pcmName').value=p.title||'';q('pcmResp').value=p.responsible||'';q('pcmKey').value=p.keyword||'';q('pcmNeeds').value=p.needs||'';q('pcmCopy').value=p.copy_text||'';q('pcmUrl').value=p.piece_url||'';
    q('pcmDel').classList.toggle('hidden',!current);delete q('pcmModal').dataset.dirty;q('pcmModal').classList.remove('hidden');q('pcmName').focus();
  }
  function close(){var m=q('pcmModal');if(m.dataset.dirty==='1'&&!confirm('¿Cerrar sin guardar lo que escribiste?'))return;hide()}
  function hide(){var m=q('pcmModal');m.classList.add('hidden');delete m.dataset.dirty;current=null}
  async function save(e){
    e.preventDefault();var v=function(id){return q(id).value.trim()||null};
    var row={publish_date:q('pcmDate').value,title:v('pcmName'),theme:v('pcmTheme'),format:v('pcmFormat'),status:q('pcmStatus').value,responsible:v('pcmResp'),keyword:v('pcmKey'),needs:v('pcmNeeds'),copy_text:v('pcmCopy'),piece_url:v('pcmUrl')};
    var b=q('pcmSave');b.disabled=true;
    try{
      var r=current?await db.from('content_posts').update(row).eq('id',current.id).select('id'):await db.from('content_posts').insert(row).select('id');
      if(r.error)throw r.error;if(!(r.data||[]).length)throw new Error('La publicación ya no existe o no tienes permiso.');
      hide();toast('Publicación guardada');month=parse(row.publish_date);load();
    }catch(err){alert('No se pudo guardar: '+(err.message||err))}finally{b.disabled=false}
  }
  async function setStatus(id,s){
    var p=posts.find(function(x){return x.id===id});if(!p)return;
    try{var r=await db.from('content_posts').update({status:s}).eq('id',id).select('id');if(r.error)throw r.error;if(!(r.data||[]).length)throw new Error('No tienes permiso.');p.status=s;toast('Estado: '+st(s)[0])}
    catch(err){alert('No se pudo cambiar el estado: '+(err.message||err))}
    render();
  }
  async function remove(){
    if(!current||!confirm('¿Eliminar esta publicación de la parrilla? No se puede deshacer.'))return;
    try{var r=await db.from('content_posts').delete().eq('id',current.id);if(r.error)throw r.error;hide();toast('Publicación eliminada');load()}catch(err){alert('No se pudo eliminar: '+(err.message||err))}
  }
  window.TecniParrilla={
    init:function(client,o){db=client;if(o&&o.toast)toast=o.toast},
    open:function(){if(!db)return;build();if(!month)month=new Date();if(!mode)mode=window.innerWidth<=760?'list':'cal';load()}
  };
})();
