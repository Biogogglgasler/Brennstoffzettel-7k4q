// Eigenständige Fassung: ersetzt die Claude-Umgebung des Tankbuchs.
// Daten liegen als daten/<Sammlung>.json ({id: Eintrag}) in einem privaten GitHub-Speicher.
// Gespeichert wird zuerst auf dem Gerät (tb-post), danach zu GitHub übertragen.
(()=>{
 const API=window.EIGEN_API||'https://api.github.com',SP=window.EIGEN_SPEICHER;
 const LK='tb-schluessel',LC='tb-kopie',LP='tb-post',LN='tb-nur',LG='tb-gesehen',LR='tb-rest';
 const $=i=>document.getElementById(i),warte=ms=>new Promise(r=>setTimeout(r,ms));
 const lies=(k,leer)=>{try{return JSON.parse(localStorage.getItem(k))??leer}catch{return leer}};
 const leg=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
 const fehl=code=>Object.assign(new Error(code),{code});
 // nur: Gerät mit dem Mitarbeiter-Link, nur tanken und Tankinhalt sehen. Blendet nur aus und ist kein echter Schutz, denn der Schlüssel ist derselbe.
 let key=lies(LK,null),nur=lies(LN,false)===true,stand=lies(LC,null),eigen={},abos=[],lauf=null,geholt=false,nochmal=false,gesperrt=false;
 const post=()=>lies(LP,[]),FORM=['firmen','einstellungen'];
 // Geliefert minus getankt seit dem letzten Füllstand (wie stand() in index.html). Mitarbeiter-Geräte zeigen und merken nur diese Zahl, nicht die Einträge.
 const liter=d=>Object.values(d||{}).reduce((s,x)=>s+(x.drin||!Number.isFinite(x.liter)?0:x.liter),0);
 const rest=()=>{const voll=!!stand?.eintraege,offen=c=>post().filter(o=>o.c===c),b=voll?0:lies(LR,null);
  return b===null?null:b+liter(wende(voll?stand.lieferungen?.d:{},offen('lieferungen')))-liter(wende(voll?stand.eintraege.d:{},offen('eintraege')))};
 const merk=()=>{try{if(nur&&stand.eintraege)leg(LR,liter(stand.lieferungen?.d)-liter(stand.eintraege.d));leg(LC,nur?Object.fromEntries(Object.entries(stand).filter(([c])=>FORM.includes(c))):stand)}catch{}};

 async function api(pfad,opt={},k=key){
  let r;try{r=await fetch(API+pfad,{cache:'no-store',signal:AbortSignal.timeout(20000),...opt,headers:{Accept:opt.roh?'application/vnd.github.raw+json':'application/vnd.github+json',Authorization:'Bearer '+k,'X-GitHub-Api-Version':'2022-11-28',...(opt.body?{'Content-Type':'application/json'}:{})}})}catch{throw fehl('netz')}
  if(r.status===401)throw fehl('gesperrt');
  return r}
 const R='/repos/'+SP.split('/').map(encodeURIComponent).join('/');
 const b64=s=>{const b=new TextEncoder().encode(s);let o='';for(let i=0;i<b.length;i+=8192)o+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(o)};

 // Nur geänderte Dateien nachladen. Fehlt das Verzeichnis, ist das ein Fehler und kein leerer Speicher.
 async function hole(k=key){
  const r=await api(R+'/contents/daten',{},k);if(!r.ok)throw fehl('netz');
  const neu={};
  for(const f of await r.json()){if(!f.name.endsWith('.json'))continue;
   const c=f.name.slice(0,-5),h=stand?.[c],e=eigen[c];
   if(nur&&![...FORM,'eintraege','lieferungen'].includes(c)&&!post().some(o=>o.c===c))continue;
   // GitHub zeigt kurz nach dem Schreiben manchmal noch die Fassung davor
   if(h&&(h.sha===f.sha||e&&e.vor===f.sha&&Date.now()<e.bis)){neu[c]=h;continue}
   const b=await api(R+'/git/blobs/'+f.sha,{roh:true},k);if(!b.ok)throw fehl('netz');
   let d;try{d=JSON.parse(await b.text())}catch{throw fehl('beschaedigt')}
   neu[c]={sha:f.sha,d}}
  for(const c in eigen)if(!neu[c]&&stand?.[c]&&eigen[c].vor===null&&Date.now()<eigen[c].bis)neu[c]=stand[c];
  stand=neu;geholt=true;merk()}
 // op: {n, c, id, d: ganzer Eintrag | null = löschen, u: nur diese Felder}
 const wende=(d,ops)=>{d={...d};for(const o of ops){if(o.u)d[o.id]={...d[o.id],...o.u};else if(o.d)d[o.id]=o.d;else delete d[o.id]}return d};
 async function schreib(c,ops){
  for(let v=0;v<6;v++){
   const h=stand[c],d=wende(h?.d,ops),sort=Object.fromEntries(Object.keys(d).sort().map(k=>[k,d[k]]));
   const r=await api(R+'/contents/daten/'+c+'.json',{method:'PUT',body:JSON.stringify({message:ops.map(o=>(o.d||o.u?'Gespeichert ':'Gelöscht ')+c+'/'+o.id).join(', ').slice(0,200),content:b64(JSON.stringify(sort,null,1)+'\n'),...(h?{sha:h.sha}:{})})});
   // Ein anderes Gerät war schneller: neu holen und die eigenen Änderungen darauf anwenden
   if(r.status===409||r.status===422){delete eigen[c];await warte(300*(v+1)+Math.random()*700);await hole();continue}
   if(r.status===404)throw fehl('nurlesen');
   if(r.status===403)throw fehl(r.headers.get('x-ratelimit-remaining')==='0'||r.headers.get('retry-after')?'netz':'nurlesen');
   if(!r.ok)throw fehl('netz');
   eigen[c]={vor:h?.sha??null,bis:Date.now()+15000};
   stand={...stand,[c]:{sha:(await r.json()).content.sha,d:sort}};
   const weg=new Set(ops.map(o=>o.n));leg(LP,post().filter(o=>!weg.has(o.n)));merk();
   return}
  throw fehl('netz')}
 async function runde(){
  await hole();const je={};for(const o of post())(je[o.c]??=[]).push(o);
  for(const c in je)await schreib(c,je[c])}
 const allein=f=>navigator.locks?navigator.locks.request('tankbuch-abgleich',f):f();
 function abgleich(){
  if(!key||gesperrt)return Promise.resolve();
  if(lauf){nochmal=true;return lauf}
  return lauf=(async()=>{do{nochmal=false;try{await allein(runde);zeig()}catch(x){gesperrt=x.code==='gesperrt'||x.code==='nurlesen';zeig(x.code);break}finally{melde()}}while(nochmal)})().finally(()=>{lauf=null})}

 const sicht=c=>nur&&!FORM.includes(c)?{}:wende(stand?.[c]?.d,post().filter(o=>o.c===c));
 // Admin: Tankungen anderer Geräte melden, bis die Meldung angetippt wird. Beim ersten Mal gilt alles Vorhandene als gesehen.
 const fremd=()=>{const g=new Set(lies(LG,[]));return Object.entries(stand?.eintraege?.d||{}).filter(([id])=>!g.has(id)).sort((a,b)=>String(b[1].erfasst||'').localeCompare(String(a[1].erfasst||'')))};
 const gesehen=()=>{try{leg(LG,[...new Set([...Object.keys(stand?.eintraege?.d||{}),...post().filter(o=>o.c==='eintraege').map(o=>o.id)])])}catch{}};
 function neues(){const k=$('neues');if(nur||!stand){k.hidden=true;return}
  if(!lies(LG,null)){if(geholt)gesehen();return}
  const a=fremd(),zahl=x=>Number(x||0).toLocaleString('de-DE',{maximumFractionDigits:2}),z=new Date,heute=z.getFullYear()+'-'+String(z.getMonth()+1).padStart(2,'0')+'-'+String(z.getDate()).padStart(2,'0');
  k.hidden=!a.length;$('neues-t').textContent=[...a.slice(0,3).map(([,e])=>(e.name||'Jemand')+': '+zahl(e.liter)+' l'+(e.fahrzeug?', '+e.fahrzeug:'')+' ('+(stand.firmen?.d[e.firma]?.name||'?')+(e.datum!==heute?', '+String(e.datum).split('-').reverse().join('.'):'')+')'),...(a.length>3?['und '+(a.length-3)+' weitere']:[])].join('\n')}
 function melde(){if(!stand)return;neues();for(const a of[...abos]){const d=sicht(a.c),x=a.id?d[a.id]??null:d,j=JSON.stringify(x)+(nur&&a.c==='eintraege'?rest():'');if(j===a.j)continue;a.j=j;
  const m={fromCache:false};a.next(a.id?{data:()=>x??undefined,metadata:m}:{docs:Object.entries(d).map(([id,e])=>({id,data:()=>e})),metadata:m})}}
 const abo=(c,id,next)=>{const a={c,id,next};abos.push(a);setTimeout(melde);return()=>{abos=abos.filter(x=>x!==a)}};
 const tu=async o=>{
  if(o.c==='eintraege'&&o.d&&!nur){const g=lies(LG,null);if(g&&!g.includes(o.id))leg(LG,[...g,o.id])}
  leg(LP,[...post(),{n:Date.now().toString(36)+Math.random().toString(36).slice(2),...o}]);zeig();setTimeout(melde);abgleich()};
 const db={collection:c=>({onSnapshot:next=>abo(c,null,next)}),doc:p=>{const[c,id]=p.split('/');return{onSnapshot:next=>abo(c,id,next),set:d=>tu({c,id,d}),update:u=>tu({c,id,u}),delete:()=>tu({c,id,d:null})}}};

 function zeig(code){document.documentElement.toggleAttribute('data-nur',nur);const n=post().length,s=$('sync');
  s.textContent=gesperrt?(code==='nurlesen'?'Dieses Gerät darf nichts mehr speichern.':'Dieses Gerät ist nicht mehr verbunden.')+(n?' '+n+' noch nicht übertragen.':'')+' Hier tippen.':n&&code?(n===1?'1 Änderung wartet':n+' Änderungen warten')+' auf Internet. Wird automatisch nachgeholt.':'';
  s.disabled=!gesperrt}

 const TEXT={gesperrt:'GitHub kennt diesen Schlüssel nicht. Bitte noch einmal ganz kopieren.',kein:'Mit diesem Schlüssel ist der Speicher „'+SP.split('/')[1]+'“ nicht erreichbar. Ist er beim Schlüssel ausgewählt?',offen:'Der Speicher „'+SP.split('/')[1]+'“ ist öffentlich. Bitte bei GitHub auf privat stellen.',nurlesen:'Der Schlüssel darf nur lesen. Er braucht bei „Contents“ die Einstellung „Read and write“.',zuviel:'Dieser Schlüssel öffnet auch andere Speicher. Bitte einen neuen machen und dort nur „'+SP.split('/')[1]+'“ auswählen.',netz:'GitHub ist gerade nicht erreichbar. Bitte noch einmal versuchen.'};
 async function pruefe(k){
  const r=await api(R,{},k);if(r.status===404||r.status===403)throw fehl('kein');if(!r.ok)throw fehl('netz');
  const j=await r.json();if(!j.private)throw fehl('offen');if(j.permissions&&!j.permissions.push)throw fehl('nurlesen');
  // Der Schlüssel geht an alle Mitarbeiter, darum darf er nichts anderes öffnen
  const a=await api('/user/repos?visibility=private&per_page=100',{},k);
  if(a.ok&&(await a.json()).some(x=>x.full_name.toLowerCase()!==SP.toLowerCase()))throw fehl('zuviel');
  const d=await api(R+'/contents/daten',{},k);
  if(d.status===404){const p=await api(R+'/contents/daten/LIESMICH.md',{method:'PUT',body:JSON.stringify({message:'Speicher eingerichtet',content:b64('Hier liegen die Einträge des Tankbuchs. Bitte nicht von Hand ändern.\n')})},k);
   if(p.status===403||p.status===404)throw fehl('nurlesen');if(!p.ok)throw fehl('netz')}
  else if(!d.ok)throw fehl('netz')}
 // Link: #<Schlüssel> = Admin, #t=<Schlüssel, umgewandelt> = Mitarbeiter (nur tanken, mit Tankinhalt)
 const ausText=t=>{let n=/#t=([\w-]+)/.exec(t)?.[1];if(n){try{n=atob(n.replace(/-/g,'+').replace(/_/g,'/'))}catch{n=''}}const k=/(github_pat_\w{20,})/.exec(n??t)?.[1];return k?{k,nur:n!=null}:null};
 const app=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
 const anker=(k,n)=>'#'+(n?'t='+btoa(k).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''):k);
 let an=()=>{};
 async function verbinde({k,nur:n}){await pruefe(k);const um=key&&n!==nur;if(um)localStorage.removeItem(LG);leg(LK,k);leg(LN,n);key=k;nur=n;gesperrt=false;if(stand)merk();navigator.storage?.persist?.().catch?.(()=>{});
  // Im Browser bleibt der Link stehen, damit er mit auf den Home-Bildschirm kommt (das iPhone trennt beide Speicher)
  if(!app())history.replaceState(null,'',anker(k,n));
  if(um)return location.reload();
  zeig();an();abgleich()}
 function maske(t='',err=false){$('v-key').value='';$('v-st').textContent=t||(key&&!gesperrt?'Dieses Gerät ist verbunden.':'');$('v-st').className=err?'err':'';$('v-teil').hidden=$('v-teil-n').hidden=!key||gesperrt||nur;$('v-neu-d').hidden=nur;$('v-weg').hidden=!key;$('v-zu').hidden=!key;if(!$('verb').open)$('verb').showModal()}

 window.eigen={maske,nur:()=>nur,rest,start(cb){an=cb;zeig();
  $('v-zu').onclick=()=>$('verb').close();$('sync').onclick=()=>maske();$('v-auf').onclick=()=>maske();
  $('v-neu').href='https://github.com/settings/personal-access-tokens/new?name=Tankbuch&expires_in=none&contents=write&target_name='+encodeURIComponent(SP.split('/')[0]);
  $('v-form').onsubmit=async ev=>{ev.preventDefault();const k=ausText($('v-key').value);if(!k)return maske('Bitte den ganzen Link oder Schlüssel einfügen.',true);
   $('v-ok').disabled=true;$('v-st').className='';$('v-st').textContent='Wird geprüft …';
   try{await verbinde(k);maske()}catch(x){const w=$('v-key').value;maske(TEXT[x.code]||TEXT.netz,true);$('v-key').value=w}$('v-ok').disabled=false};
  const teile=async n=>{const url=location.origin+location.pathname+anker(key,n);try{if(navigator.share)await navigator.share({title:'Tankbuch',url});else{await navigator.clipboard.writeText(url);$('v-st').textContent='Link kopiert.'}}catch(x){if(x?.name!=='AbortError')$('v-st').textContent='Das hat nicht geklappt. Bitte noch einmal tippen.'}};
  $('neues').onclick=()=>{gesehen();neues()};$('v-teil').onclick=()=>teile(false);$('v-teil-n').onclick=()=>teile(true);
  $('v-weg').onclick=()=>{const n=post().length;if($('v-weg').dataset.ja!=='1'){$('v-weg').dataset.ja='1';$('v-weg').textContent=n?n+' nicht übertragene gehen verloren. Trotzdem trennen?':'Wirklich trennen?';return}
   for(const k of[LK,LN,LC,LP,LG,LR])localStorage.removeItem(k);history.replaceState(null,'',location.pathname);location.reload()};
  addEventListener('online',abgleich);document.addEventListener('visibilitychange',()=>{if(!document.hidden)abgleich()});
  setInterval(()=>{if(!document.hidden)abgleich()},window.EIGEN_TAKT||30000);
  addEventListener('storage',e=>{if(e.key===LC)stand=lies(LC,stand);if([LC,LP,LG].includes(e.key))melde()});
  // Auf dem Home-Bildschirm trägt das Symbol für immer den alten Link, darum gilt dort der gemerkte Zugang
  const neuerLink=()=>{const h=ausText(location.hash);if(!h||key&&(app()||h.k===key&&h.nur===nur))return false;
   verbinde(h).then(()=>{if($('verb').open)$('verb').close()},x=>{if(!key)maske(TEXT[x.code]||TEXT.netz,true)});return true};
  addEventListener('hashchange',neuerLink);
  if(key){an();abgleich()}
  if(!neuerLink()&&!key)maske()}};
 window.claude={use:async n=>n==='db'?(key?db:null):n==='downloads'?{save:async o=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([o.data],{type:'text/csv;charset=utf-8'}));a.download=o.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}}:null};
 if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
