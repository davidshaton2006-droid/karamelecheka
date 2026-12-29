import {section,employment} from './planning.js?v=080';
import {residentTrafficSignals} from './resident-traffic.js?v=080';
import {sites,position,snap,gridRadius} from './streets.js?v=080';
import {World} from './world.js?v=080';
import {icon,hydrateIcons,actionIcon} from './icons.js?v=080';
import {modelsReady} from './pet-models.js?v=080';
import {ensureTown,townStats,grow,projects,construct,design,upgradeLot,destroyLot,restoreLot,removedLots,requestFor,serve,mission,recordGoal,claimGoal,dispatchOptions,startTrip,finishTrip,budget} from './town.js?v=080';
import {createStroke,resetStrokePointer,sampleStroke,bathCoverage,nextBathMode,holdProgress,scoreThrow} from './care.js?v=080';
import {bindTouchControls} from './touch-controls.js?v=080';
import {simulate,refillDevice,remainingDeviceHours,recordParkVisit} from './simulation.js?v=080';
import {openSaveStore,SAVE_KEY} from './save-store.js?v=080';
hydrateIcons();
const $=s=>document.querySelector(s),day=86400000,clamp=x=>Math.max(0,Math.min(100,x)),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const breeds={cat:['Домашняя','Британская','Мейн-кун','Шотландская','Сиамская','Сибирская'],dog:['Корги','Лабрадор','Шпиц','Бигль','Пудель','Такса','Джек-рассел']},coats=['Карамельный','Белый','Чёрный','Рыжий','Серый','Шоколадный','Пятнистый'],traits=['Ласковый','Игривый','Спокойный','Любопытный','Независимый'],outfits=['Без одежды','Мятный шарф','Розовый бант','Золотой ошейник'];
function newPet(species='cat',name='Карамелька',breed='Домашняя',coat='Карамельный',trait='Ласковый',house=0){return {id:uid(),species,name,breed,coat,trait,house,age:.6,xp:0,needs:{food:75,water:80,clean:72,mood:83,health:100},location:'home',missing:false,hotelUntil:0,outfit:'Без одежды',care:0}}
const fresh=()=>({coins:350,last:Date.now(),pets:[newPet()],active:null,house:0,houses:[{name:'Мой домик',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:true},{name:'Садовый домик',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:false}],tasks:{day:'',counts:{},claimed:[]},lifetime:{care:0,earned:0,walk:0,blocks:0},inventory:['Без одежды'],record:0,block:null});
const saveStore=await openSaveStore({storage:()=>window.localStorage,fresh,newPet,locks:navigator.locks});let s=saveStore.state;ensureTown(s);s.town.gridRadius??=s.town.radius;budget(s.town,Date.now());let view='home',gesture=null,world=null,toastTimer,tabName='',lastTick=Date.now(),category='care';
function pet(){return s.pets.find(x=>x.id===s.active)||s.pets[0]}function emptyHome(){return view==='home'&&!s.pets.some(p=>p.house===s.house)}function house(){return s.houses[s.house]}function level(p){return 1+Math.floor(Math.sqrt(p.xp/25))}function ageText(a){if(a<1)return Math.max(1,Math.floor(a*12))+' мес.';return (Math.round(a*10)/10).toString().replace('.',',')+' г.'}function humanAge(p){let a=p.age;return Math.round(a<=1?a*15:a<=2?15+(a-1)*9:24+(a-2)*(p.species==='cat'?4:5))}function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
const dateKey=()=>new Date().toLocaleDateString('sv-SE');function resetTasks(){let d=dateKey();if(s.tasks.day!==d)s.tasks={day:d,counts:{},claimed:[]}}
function save(){if(!saveStore.issue)s.last=lastTick;if(!saveStore.save(s))showSaveIssue()}
function downloadSave(text,filename){const blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function showSaveIssue(){const issue=saveStore.issue;if(!issue)return;let overlay=$('#saveIssue');if(overlay)return;
  overlay=document.createElement('section');overlay.id='saveIssue';overlay.setAttribute('role','alertdialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','saveIssueTitle');Object.assign(overlay.style,{position:'fixed',inset:'0',zIndex:'10000',background:'#243129e8',display:'grid',placeItems:'center',padding:'20px'});const panel=document.createElement('div');Object.assign(panel.style,{width:'min(100%,440px)',maxHeight:'90vh',overflow:'auto',background:'#fffaf1',color:'#26332b',padding:'20px',borderRadius:'18px',boxSizing:'border-box',display:'grid',gap:'12px'});const title=document.createElement('h2');title.id='saveIssueTitle';title.textContent='Защита сохранения';const detail=document.createElement('p');detail.textContent=({busy:'Игра уже открыта в другой вкладке. Закрой её и обнови эту страницу, чтобы продолжить.',conflict:'Сохранение изменилось в другой вкладке. Новые записи остановлены, чтобы не потерять прогресс. Скачай текущий прогресс перед обновлением.',repair:issue.divergent?'Основная запись и резервная копия отличаются, хотя имеют одну версию. Выбери нужную; обе исходные записи будут сохранены.':issue.fromBackup?'Найдена более свежая резервная копия. Можно восстановить её, сохранив исходную запись.':issue.newGame?'Старое сохранение не удалось прочитать. Оно не удалено. Можно скачать его или начать новую игру после резервного копирования.':'В сохранении не хватает данных или есть повреждения. Найденный прогресс сохранён; восстановление заполнит только повреждённые поля.',write:'Не удалось записать прогресс. Проверь свободное место и доступ к памяти браузера, скачай текущий прогресс и повтори сохранение.',future:'Формат сохранения создан другой версией игры. Он не будет перезаписан.',unavailable:'Хранилище браузера недоступно. Записи остановлены; проверь настройки и обнови страницу.',state:'В текущем прогрессе обнаружены некорректные данные. Записи остановлены, чтобы сохранить последнюю исправную копию.'})[issue.kind]||'Записи остановлены. Сохрани копию прогресса и обнови страницу.';panel.append(title,detail);$('#game').inert=true;$('#modal').inert=true;
  const addButton=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='primary full';b.textContent=label;b.onclick=e=>{e.stopPropagation();fn()};panel.append(b);return b};const raw=saveStore.exportRaw();if(raw)addButton('Скачать исходное сохранение',()=>downloadSave(raw,'karamelecheka-original.json'));if(!['future','unavailable','busy'].includes(issue.kind)&&!issue.newGame)addButton(issue.fromBackup?'Скачать резервный прогресс':'Скачать текущий прогресс',()=>downloadSave(saveStore.exportProgress(s),'karamelecheka-progress.json'));
  if(issue.kind==='repair'&&saveStore.alternative)addButton('Восстановить основную запись',()=>{s=saveStore.alternative;lastTick=s.last;const ok=saveStore.recover(s);overlay.remove();$('#game').inert=false;$('#modal').inert=false;if(!ok)showSaveIssue();else location.reload()});
  if(issue.kind==='repair')addButton(issue.newGame?'Начать новую игру с резервной копией':'Восстановить прогресс',()=>{s.last=lastTick;const ok=saveStore.recover(s);overlay.remove();$('#game').inert=false;$('#modal').inert=false;if(!ok)showSaveIssue();else rebuild()});
  if(issue.kind==='write')addButton('Повторить сохранение',()=>{s.last=lastTick;const ok=saveStore.retry(s);overlay.remove();$('#game').inert=false;$('#modal').inert=false;if(!ok)showSaveIssue();else rebuild()});
  const refresh=addButton('Обновить страницу',()=>location.reload());overlay.append(panel);document.body.append(overlay);refresh.focus();
}
function inc(k,n=1){resetTasks();recordGoal(s,k,n);s.tasks.counts[k]=(s.tasks.counts[k]||0)+n}
function earn(n){n=Math.floor(n);s.coins+=n;s.lifetime.earned+=n;updateWallet()}
function spend(n){if(s.coins<n){toast('Не хватает монет. Загляни в мини-игры!');return false}s.coins-=n;updateWallet();return true}
let wasHidden=document.visibilityState==='hidden';
function advanceClock(now=Date.now(),offline=wasHidden){if(now<lastTick){lastTick=now;return}const suspended=offline||now-lastTick>10*60_000;simulate(s,{from:lastTick,to:now,offline:suspended});lastTick=now;if(suspended&&!offline)simulate(s,{from:now,to:now,offline:false})}
const loadedAt=Date.now();let absent=Math.max(0,(loadedAt-s.last)/3600000);
simulate(s,{from:Math.min(s.last,loadedAt),to:loadedAt,offline:true});lastTick=loadedAt;
if(!wasHidden)simulate(s,{from:lastTick,to:lastTick,offline:false});resetTasks();save();
function toast(t){let el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2800)}
function effect(icon,x,y){let el=document.createElement('span');el.className='effect';el.innerHTML=visualIcon(icon);let r=$('#stage').getBoundingClientRect();el.style.left=Math.max(5,Math.min(r.width-35,x-r.left))+'px';el.style.top=Math.max(14,Math.min(r.height-40,y-r.top))+'px';$('#effects').append(el);setTimeout(()=>el.remove(),1150)}
function updateWallet(){$('#coins').textContent=s.coins.toLocaleString('ru-RU')}
function status(p){return p.missing?'Нужно найти':p.hotelUntil>Date.now()?'В гостинице':p.needs.health<35?'Приболел':p.needs.mood<30?'Грустит':'Всё хорошо'}
const stats=[['food','Сытость','feed','#c89e63'],['water','Вода','water','#81aeb3'],['clean','Чистота','wash','#96ab7a'],['mood','Настроение','heart','#c78f8e'],['health','Здоровье','vet','#82a776']];
const visualIcons={'🐈':'cat','🐕':'dog','🥣':'feed','💧':'water','🫧':'wash','♡':'heart','🎾':'ball','✦':'brush','★':'train','🌙':'sleep','🎀':'clothes','🧣':'clothes','✨':'train','🏡':'house','🏠':'house','⌂':'house','🌳':'park','🛍':'shop','✚':'vet','🩺':'vet','💊':'vet','🛏':'hotel','🌞':'sun','☀':'sun','🔎':'find','🐾':'paw','▦':'map','▩':'blocks','🪴':'park'};
function visualIcon(v){return icon(visualIcons[v]||v||'paw')}
function renderPanel(){if(emptyHome()){$('#petPanel').classList.remove('compact');$('#petPanel').innerHTML='<div class="profile"><div class="name"><h3>Дом пока пуст</h3><p>Заведи или пересели питомца</p></div></div>';return}let p=pet(),lv=level(p),lo=(lv-1)**2*25,hi=lv**2*25,xp=Math.max(0,Math.min(100,(p.xp-lo)/(hi-lo)*100));$('#petPanel').classList.toggle('compact',['city','shop','hotel','vet'].includes(view));$('#petPanel').innerHTML='<div class="profile"><button class="pet-profile-hit" data-tab="pets" aria-label="Мои питомцы"><div class="avatar">'+icon(p.species==='cat'?'cat':'dog')+'</div><div class="name"><h3>'+esc(p.name)+'</h3><p>'+esc(status(p))+' · '+ageText(p.age)+'</p></div></button></div><div class="level-line"><span>Уровень '+lv+'</span><span class="level-track"><b style="width:'+xp+'%"></b></span></div><div class="stats">'+stats.map(([k,a,i,c])=>'<div class="stat" role="meter" aria-label="'+a+'" aria-valuenow="'+Math.round(p.needs[k])+'" aria-valuemin="0" aria-valuemax="100" title="'+a+'">'+icon(i)+'<div class="bar"><i style="width:'+p.needs[k]+'%;background:'+(p.needs[k]<25?'#d97575':c)+'"></i></div><span class="stat-number">'+Math.round(p.needs[k])+'</span></div>').join('')+'</div>'}
function button(label,i,cmd,sub=''){return '<button class="action '+(gesture?.mode===cmd?'selected':'')+'" data-action="'+esc(cmd)+'" title="'+label+'"><span class="ico">'+icon(actionIcon(cmd.split(':')[0]))+'</span>'+label+(sub?'<small>'+sub+'</small>':'')+'</button>'}
function renderContext(){if(blueprint&&view==='city')return renderBuild();let p=pet(),extra='',actions='',tabs='';if(emptyHome()){extra='Посели друга в этот дом';actions=button('Новый друг','','adopt')+button('Питомцы','','pets')+button('Ремонт','','houses')+button('Магазин','','shopItems')}else if(p.missing&&view!=='city'){extra='Друг ждёт помощи';actions=button('Найти','','find')+button('Ветеринар','','vet')+button('Город','','city')+button('Питомцы','','pets')}
else if(p.hotelUntil>Date.now()&&view!=='city'&&view!=='hotel'){extra='Уход оплачен';actions=button('Забрать','','return')+button('Продлить','','hotel')+button('Город','','city')+button('Питомцы','','pets')}
else if(view==='city'){actions=button('Строить','','chooseTool')+button('Мэрия','','mayor')+button('Места','','places')+button(world?.cityTime==='evening'?'Закат':'День','','cityLight','Свет')}
else if(view==='park'){extra='Коснись дорожки, чтобы идти вместе';actions=button('Мяч','','quickBall')+button('Ласка','','pet')+button('Домой','','home')+button('Город','','city')}
else if(view==='shop'){extra='Инвентарь и новые друзья';actions=button('Предметы','','shopItems')+button('Одежда','','clothes')+button('Новый друг','','adopt')+button('Дома','','houses')}
else if(view==='vet'){extra='Клиника открыта';actions=button('Осмотр','','exam')+button('Лечение','','heal')+button('Дом','','home')+button('Парк','','park')}
else if(view==='hotel'){extra='Уход в отсутствие';actions=button('Сутки','','hotel24')+button('3 дня','','hotel72')+button('Неделя','','hotel168')+button('Забрать','','return')}
else{actions=button('Забота','','careMenu')+button('Мяч','','quickBall')+button('Прогулка','','park')+button('Мой дом','','decor')}
$('#context').innerHTML='<div class="actions">'+actions+'</div>';
$('#game').dataset.view=view;
}
function update(){updateWallet();renderPanel();renderContext();save()}
function sceneTitle(){const titles={home:['ДОМ № '+(s.house+1),house().name,emptyHome()?'Этот дом ждёт нового жильца':'Нажми на питомца, чтобы приблизиться'],close:['БЛИЖЕ К ДРУГУ',pet().name,'Проведи пальцем по питомцу'],city:['ТВОЙ ГОРОД','Карамельный город','Строй и редактируй здания и улицы'],park:['ПРОГУЛКА','Солнечный парк','Поиграй с питомцем на свежем воздухе'],shop:['ПОКУПКИ','Лавка заботы','Еда, одежда и уютные вещи'],vet:['ЗДОРОВЬЕ','Добрая ветклиника','Помогаем питомцам выздоравливать'],hotel:['ОТДЫХ','Зоогостиница','Пусть питомец будет под присмотром']};let a=titles[view]||titles.home;$('#sceneTag').textContent=a[0];$('#sceneTitle').textContent=a[1];$('#sceneHint').textContent=a[2];$('#brandContext').textContent=view==='city'?'Город питомцев':view==='close'?'Время вместе':a[1];$('#game').dataset.view=view;let h=new Date().getHours();$('#weather').innerHTML=icon(h>=6&&h<19?'sun':'sleep')+'<span>'+(h<6?'Ночь':h<12?'Утро':h<19?'День':'Вечер')+'</span>'}
// The center is an ordinary editable town scene; no packed model is loaded.
function buildScene(){world?.build(view,s)}
function rebuild(){sceneTitle();buildScene();document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.go===(view==='home'||view==='close'?'home':'city')));update()}
function go(v){if(blueprint){world.hidePlan();setTool(null)}advanceClock();let previousView=view;if(v==='city')ensureTown(s);stopGesture();closeModal();if(v==='home2'){if(!s.houses[1].unlocked){openHouses();return}s.house=1;let p=s.pets.find(p=>p.house===1);if(p)s.active=p.id;view='home'}else if(v==='home'){s.house=0;let q=s.pets.find(p=>p.house===0);if(q)s.active=q.id;view='home'}else{view=v;if(v==='park'&&recordParkVisit(pet(),previousView,lastTick)){inc('walk');s.lifetime.walk++;earn(8);toast('+8 монет за прогулку!')}}rebuild()}
function marker(c){if(blueprint){if(blueprint.kind==='inspect')inspectHit(c);return}if(c.startsWith('city:lot:'))openLot(c.slice('city:lot:'.length));else if(c.startsWith('lot:'))openLot(c.slice(4));else if(c.startsWith('city:'))go(c.slice(5));else if(c.startsWith('object:')){startGesture(c.slice(7));if(c==='object:ball')beginFetch({})}else if(c.startsWith('pet:')){let id=c.slice(4);if(['city','park'].includes(view)&&id===s.active){world?.play('touch');toast(pet().species==='cat'?'Мур-р!':'Гав!');return}if(view==='close'&&s.active===id){startGesture('pet');return}s.active=id;s.house=pet().house;view='close';category='care';rebuild()}else if(c.startsWith('house:'))actions(c);else go(c)}
try{world=new World($('#world'),$('#markers'),marker)}catch(e){console.error('3D:',e);$('#world').innerHTML='<div style="padding:80px 20px;text-align:center;font-size:70px">🐈</div><p style="text-align:center">Для 3D включи WebGL. Действия ухода доступны и без него.</p>'}
const careModes={
 feed:{title:'Насыпаем корм',text:'Удерживай корм над самой миской — питомец подойдёт и поест',key:'food',gain:30,icon:'feed',xp:6,kind:'pour'},
 water:{title:'Наливаем воду',text:'Лей воду в миску и удерживай палец, пока она наполняется',key:'water',gain:32,icon:'water',xp:5,kind:'pour'},
 wet:{title:'1/4 · Намочить шерсть',text:'Веди воду сверху вниз прямо по шерсти',key:'clean',gain:0,icon:'water',xp:0,kind:'stroke'},
 wash:{title:'2/4 · Намылить шерсть',text:'Растирай мыло по шерсти, покрывая разные участки',key:'clean',gain:0,icon:'wash',xp:0,kind:'stroke'},
 rinse:{title:'3/4 · Смыть пену',text:'Смывай пену струёй сверху вниз прямо с шерсти',key:'clean',gain:0,icon:'water',xp:0,kind:'rinse'},
 dry:{title:'4/4 · Высушить шерсть',text:'Мягко растирай шерсть полотенцем',key:'clean',gain:42,icon:'towel',xp:8,kind:'stroke'},
 pet:{title:'Гладим питомца',text:'Плавно проведи ладонью вдоль спинки; быстрые рывки не считаются',key:'mood',gain:24,icon:'pet',xp:6,kind:'stroke'},
 ball:{title:'Бросаем мяч',text:'Коснись мяча или брось его свайпом',key:'mood',gain:26,icon:'ball',xp:7,kind:'flick'},
 brush:{title:'Расчёсываем шерсть',text:'Делай длинные движения в одном направлении',key:'clean',gain:25,icon:'brush',xp:6,kind:'stroke'},
 train:{title:'Учимся командам',text:'Коснись питомца 4 раза, давая команду',key:'mood',gain:19,icon:'train',xp:18,kind:'tap'},
 sleep:{title:'Время отдыхать',text:'Удерживай ладонь прямо на питомце, пока он засыпает',key:'health',gain:15,icon:'sleep',xp:5,kind:'hold'}
};
let target=document.createElement('div');target.className='gesture-target';target.hidden=true;$('#stage').append(target);
let holdTimer=null,targetLoop=0;
const careFeedback=document.createElement('span');careFeedback.className='care-feedback';careFeedback.setAttribute('aria-live','polite');$('#gesture').append(careFeedback);
const careCoverage=document.createElement('div');careCoverage.className='care-coverage';careCoverage.setAttribute('aria-label','Обработка шерсти');careCoverage.innerHTML='<i>Голова</i><i>Спина</i><i>Круп</i>';$('#gesture').append(careCoverage);
function clearCareTrail(){careCoverage.querySelectorAll('i').forEach(n=>n.style.setProperty('--coverage','0%'))}
function indicateContact(hit){
 if(!careCoverage.hidden){
  const zone=hit?.zone;
  for(const [i,bar] of [...careCoverage.children].entries())bar.classList.toggle('active',zone===i);
  const label=careCoverage.children[zone]?.textContent;
  const text=label?(bathCoverage(gesture.stroke,zone)>=1?label+' · готово':label):'Проведи по шерсти';
  if(careFeedback.textContent!==text)careFeedback.textContent=text;
  careFeedback.classList.toggle('contact',!!hit);
  return;
 }
 const mode=gesture?.mode,text=mode==='ball'?(hit?'Мяч в руке':'Коснись мяча'):hit?(['feed','water'].includes(mode)?'Миска':'Касание'):['feed','water'].includes(mode)?'Попади в миску':'Коснись питомца';if(careFeedback.textContent!==text)careFeedback.textContent=text;careFeedback.classList.toggle('contact',!!hit)}
function targetPosition(){let r=$('#stage').getBoundingClientRect(),mode=gesture?.mode,area=world?.gestureBounds?.(mode),anchor=world?.gestureTarget(mode),anchorFits=area&&anchor&&Math.abs(anchor.x-area.x)<=area.rx&&Math.abs(anchor.y-area.y)<=area.ry,p=(anchorFits?anchor:area)||anchor||{x:r.left+r.width*.55,y:r.top+r.height*.54};if(mode==='train'){let k=Math.round(gesture.value/25);p={x:p.x+[-46,54,30,-32][k%4],y:p.y+[-56,-28,28,40][k%4]}}const padX=Math.min(36,r.width*.2),padY=Math.min(24,r.height*.12),panel=$('#gesture')?.getBoundingClientRect(),maxY=panel?.height>0?Math.min(r.bottom,panel.top-6):r.bottom;const x=Math.max(r.left+padX,Math.min(r.right-padX,p.x)), y=Math.max(r.top+padY,Math.min(maxY-padY,p.y-(anchorFits?0:(area?.ry||0)*.14)));const rx=Math.max(20,Math.min(area?area.rx*.65:r.width*.21,r.width*.22,95,Math.min(x-r.left,r.right-x))),ry=Math.max(18,Math.min(area?area.ry*.66:r.height*.19,r.height*.30,95,Math.min(y-r.top,maxY-y)));return {x,y,rx,ry}}
function positionTarget(){if(!gesture)return;let p=targetPosition(),r=$('#stage').getBoundingClientRect(),large=['stroke','rinse'].includes(careModes[gesture.mode].kind);target.style.width=(large?p.rx*2:60)+'px';target.style.height=(large?p.ry*2:60)+'px';target.style.left=(p.x-r.left)+'px';target.style.top=(p.y-r.top)+'px';target.classList.toggle('large',large);target.hidden=true;}
function cursorAt(e){let r=$('#stage').getBoundingClientRect(),c=$('#toolCursor');c.hidden=false;c.style.left=(e.clientX-r.left)+'px';c.style.top=(e.clientY-r.top)+'px';if(c.dataset.mode!==gesture.mode){c.dataset.mode=gesture.mode;c.innerHTML=icon(careModes[gesture.mode].icon)}}
function showGesture(mode){let m=careModes[mode];$('#gestureTitle').textContent=m.title;$('#gestureText').textContent=m.text;$('#gestureIcon').innerHTML=icon(m.icon);$('#gestureProgress').value=0;$('#gestureProgress').hidden=mode==='ball';$('#gesture').hidden=false;$('#stage').classList.add('in-gesture');$('#toolCursor').hidden=true;target.hidden=true;careCoverage.hidden=!['wet','wash','rinse','dry'].includes(mode);clearCareTrail();indicateContact(null);document.querySelectorAll('.action').forEach(b=>b.classList.toggle('selected',b.dataset.action===(!careCoverage.hidden?'wash':mode)))}
function startGesture(mode){advanceClock();if(!careModes[mode])return;if(mode==='wash')mode='wet';if(emptyHome()){toast('Сначала посели питомца в этот дом');return}let p=pet();if(p.missing||p.location==='hotel'){toast('Сначала верни питомца домой');return}stopGesture();closeModal();if(['feed','water','sleep'].includes(mode)){if(view!=='home'){view='home';s.house=p.house;rebuild()}}else if(mode==='ball'){if(view!=='park'&&view!=='home'){view='home';s.house=p.house;rebuild()}}else{if(view!=='close'){view='close';s.house=p.house;rebuild()}}gesture={mode,value:0,down:false,last:null,stroke:createStroke(mode)};showGesture(mode);world?.setCareFocus(mode);positionTarget();
 if(['feed','water','sleep'].includes(mode))homeAction(mode);
}
function beginFetch(info){
 const g=gesture;
 if(g?.mode!=='ball'||g.busy)return;
 if(!world?.launchBall(info,()=>{if(gesture===g)completeCare('ball')})){toast('Попробуй бросить в другую сторону');return}
 g.busy=true;$('#gestureTitle').textContent=pet().name+' ловит мяч';
 $('#gestureText').textContent='Подожди, пока питомец вернёт мяч';
 careFeedback.textContent='';$('#toolCursor').hidden=true;
}
function homeAction(mode){
 const g=gesture,a=world?.activePet()?.a;
 if(!a)return;
 g.busy=true;
 const bed=mode==='sleep',x=bed?-3:mode==='feed'?-2.22:-1.34;
 a.userData.walkPath=[];
 a.userData.destination=new a.position.constructor(x,.14,bed?-.95:.76);
 $('#gestureText').textContent=pet().name+' идёт '+(bed?'к лежанке':'к миске');
 careFeedback.textContent='';
 let start;
 function tick(now){
  if(g!==gesture)return;
  if(!a.userData.destination){
   if(!start){start=now;a.rotation.y=bed?.75:0;$('#gestureText').textContent=bed?'Тихий час':mode==='feed'?'Приятного аппетита!':'Пьёт свежую воду'}
   const t=Math.min(1,(now-start)/(bed?3800:2400));
   if(bed)a.position.y=.14+.34*Math.min(1,t*8);
   world.play(mode,{coverage:Math.min(1,t*3),strength:.9});
   $('#gestureProgress').value=t*100;
   if(t===1){completeCare(mode);return}
  }
  targetLoop=requestAnimationFrame(tick);
 }
 targetLoop=requestAnimationFrame(tick);
}

function stopGesture(){clearCareTrail();if(gesture){
 if(gesture.busy){
  world?.cancelFetch();
  const a=world?.activePet()?.a;
  if(a){a.userData.destination=null;a.userData.walkPath=[]}
 }
 world?.resetCareFocus();world?.clearFoam()}gesture=null;clearInterval(holdTimer);holdTimer=null;cancelAnimationFrame(targetLoop);$('#gesture').hidden=true;$('#stage').classList.remove('in-gesture');$('#toolCursor').hidden=true;target.hidden=true;document.querySelectorAll('.action.selected').forEach(b=>b.classList.remove('selected'))}
function completeCare(mode,info){advanceClock();let p=pet(),m=careModes[mode];const next=nextBathMode(mode);if(next){clearInterval(holdTimer);gesture={mode:next,value:0,down:false,last:null,stroke:createStroke(next)};showGesture(next);return}let old=level(p),before=p.needs[m.key];p.needs[m.key]=clamp(before+m.gain);if(mode==='dry')p.needs.mood=clamp(p.needs.mood+8);if(mode==='feed'||mode==='water'){p.needs.health=clamp(p.needs.health+2);refillDevice(s.houses[p.house],mode==='feed'?'feeder':'waterer',lastTick)}let reward=before<96?12:3;if(mode==='train'){reward=15;p.skills=(p.skills||0)+1}p.xp+=m.xp;p.care++;s.lifetime.care++;inc('care');inc(mode==='dry'?'wash':mode);earn(reward+(level(p)>old?25:0));stopGesture();world?.play(mode==='sleep'?'sleep':'happy',info);toast((level(p)>old?'Новый уровень! +25 монет · ':'')+'+'+reward+' монет, +'+m.xp+' опыта');update()}
function advance(n,e){if(!gesture)return;let g=gesture;g.value=Math.min(100,g.value+n);$('#gestureProgress').value=g.value;if(g.value>=99.999999&&g.mode!=='ball'){let mode=g.mode;completeCare(mode)}}
function within(e,rad=73){let p=targetPosition();return Math.hypot(e.clientX-p.x,e.clientY-p.y)<rad}
const canvas=$('#world');
// Only ray-tested model/utensil hits can contribute to care. The projected
// bounds provide a distance unit, not a hit area.
function careHit(e,mode){return world?.careHit?world.careHit(e,mode):world?.gestureHit?.(e,mode)||null}
function carePoint(e,hit){let p=gesture?.strokeScale||{rx:95,ry:95};const zone=Number.isInteger(hit?.zone)?hit.zone:Number.isFinite(hit?.bodyX)?Math.max(0,Math.min(2,Math.floor(hit.bodyX*3))):undefined;return {x:e.clientX/Math.max(55,p.rx),y:e.clientY/Math.max(55,p.ry),t:performance.now(),contact:!!hit,zone}}
function contactInfo(hit,extra={}){return {local:hit?.local,region:hit?.region,point:hit?.point,...extra}}
function careDown(e){if(!gesture||gesture.busy)return;let g=gesture,kind=careModes[g.mode].kind,hit=careHit(e,g.mode),now=performance.now();g.down=true;const bounds=world?.gestureBounds?.(g.mode)||targetPosition();g.strokeScale={rx:Math.min(130,Math.max(55,bounds.rx)),ry:Math.min(130,Math.max(55,bounds.ry))};g.last={x:e.clientX,y:e.clientY,t:now};g.point={clientX:e.clientX,clientY:e.clientY};g.throwOrigin=kind==='flick'&&hit?{x:e.clientX,y:e.clientY,t:now}:null;indicateContact(hit);if(hit)cursorAt(e);else $('#toolCursor').hidden=true;resetStrokePointer(g.stroke);sampleStroke(g.stroke,carePoint(e,hit));if(kind==='tap'&&hit){world?.play('train',contactInfo(hit));advance(25,e)}else if(kind==='pour'||kind==='hold'){clearInterval(holdTimer);let last=now;holdTimer=setInterval(()=>{if(gesture!==g||!g.down){clearInterval(holdTimer);return}let t=performance.now(),h=careHit(g.point,g.mode),gain=holdProgress(t-last,!!h,g.mode);last=t;indicateContact(h);if(gain){world?.play(g.mode,contactInfo(h,{coverage:Math.min(1,(g.value+gain)/100),strength:.7}));advance(gain,g.point)}},140)}else if(hit&&g.mode==='pet')world?.play('touch',contactInfo(hit,{strength:.35}))}
function careMove(e){if(!gesture?.down)return;let g=gesture,kind=careModes[g.mode].kind,hit=careHit(e,g.mode);g.point={clientX:e.clientX,clientY:e.clientY};indicateContact(hit);if(hit||g.throwOrigin)cursorAt(e);else $('#toolCursor').hidden=true;if(kind==='flick')return;if(kind!=='stroke'&&kind!=='rinse')return;const point=carePoint(e,hit),result=sampleStroke(g.stroke,point);if(!result.accepted)return;const info=contactInfo(hit,{zone:result.zone,direction:result.direction,strength:result.strength});if(!careCoverage.hidden){
 info.coverage=bathCoverage(g.stroke,result.zone);
 careCoverage.children[result.zone].style.setProperty('--coverage',100*info.coverage+'%');
 if(info.coverage===1)indicateContact(hit);
}
world?.play(g.mode,info);const delta=Math.max(0,result.value-g.value);if(delta>0)advance(delta,e)}
function careUp(e,cancel=false){clearInterval(holdTimer);holdTimer=null;if(!gesture||gesture.busy)return;let g=gesture;g.down=false;g.last=null;resetStrokePointer(g.stroke);$('#toolCursor').hidden=true;indicateContact(null);if(!cancel&&g.mode==='ball'){const info=scoreThrow(g.throwOrigin,{x:e.clientX,y:e.clientY},performance.now());if(info||g.throwOrigin)beginFetch(info||{});else toast('Коснись мяча')}g.throwOrigin=null}
bindTouchControls({canvas,getWorld:()=>world,gestureActive:()=>Boolean(gesture),careDown,careMove,careUp,onTap(e){if(blueprint)return selectPoint(e);let id=world?.getHit(e);if(id)marker(id);else if(!blueprint)world?.walkTo(e)}});
$('#cancelGesture').onclick=stopGesture;$('#cameraLeft').onclick=()=>world?.rotate(-1);$('#cameraRight').onclick=()=>world?.rotate(1);$('#zoom').onclick=()=>{stopGesture();if(view==='home'){if(emptyHome()){toast('В этом доме пока нет питомца');return}view='close';rebuild()}else if(view==='close'){view='home';rebuild()}else world?.toggleZoom()};
function modal(title,html,name){
 if(blueprint&&!['build'].includes(name)){world.hidePlan();setTool(null)}
 stopGesture();tabName=name||'';$('#modal').dataset.page=tabName;$('.sheet').scrollTop=0;$('#modalTitle').textContent=title;$('#modalContent').innerHTML=html;$('#modal').hidden=false;document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===name))}
function closeModal(){cancelDrag();$('#modalContent').replaceChildren();$('#modal').hidden=true;tabName='';document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.go===(view==='home'||view==='close'?'home':'city')))}
$('#close').onclick=closeModal;$('#modal').addEventListener('click',e=>{if(e.target===$('#modal'))closeModal()});
function card(symbol,title,desc,btn,cmd,disabled=false){return '<div class="card"><span class="icon">'+visualIcon(symbol)+'</span><div class="grow"><h3>'+title+'</h3><p>'+desc+'</p></div>'+(btn?'<button class="primary" data-action="'+esc(cmd)+'" '+(disabled?'disabled':'')+'>'+btn+'</button>':'')+'</div>'}

function townLabel(p){if(!p)return 'Здание';return projects[p.kind]?.[0]||({player:'Мой дом',home2:'Второй дом',park:'Парк',shop:'Магазин',vet:'Клиника',hotel:'Зоогостиница'})[p.kind]||'Свободный участок'}
const destinations={player:'home',home2:'home2',park:'park',shop:'shop',vet:'vet',hotel:'hotel'};
const shortcuts=(items)=>'<div class="shortcuts">'+items.map(([label,key])=>button(label,'',key)).join('')+'</div>';
function openCare(){
 modal('Забота о питомце',shortcuts([['Корм','feed'],['Вода','water'],['Сон','sleep'],['Купание','wash'],['Щётка','brush'],['Ласка','pet'],['Мяч','ball'],['Команды','train'],['Врач','vet']]),'care');
}
function openPlaces(){
 modal('Куда пойдём?',shortcuts([['Дом','home'],['Дом 2','home2'],['Парк','park'],['Магазин','shop'],['Клиника','vet'],['Отель','hotel'],['Мэрия','mayor'],['Соседи','population'],['Дома','houses']]),'places');
}
function mayorStatus(){
 const m=mission(s);
 return '<div class="career"><strong>Мэр · уровень '+m.level+'</strong> · '+(m.index%3)+'/3 до повышения<p>'+m.title+' · '+m.progress+'/'+m.target+'</p><progress max="'+m.target+'" value="'+m.progress+'"></progress>'+
 (m.progress>=m.target?'<button class="primary" data-action="reward">Получить '+m.reward+' монет</button>':'<button class="secondary" data-action="'+({care:'careMenu',service:'population',blocks:'blocks',pairs:'pairs',train:'train',ball:'ball'})[m.key]+'">К заданию · +'+m.reward+'</button>')+'</div>';
}
function openMayor(){
 const n=townStats(s),funds=budget(s.town,Date.now()),work=funds.work;
 modal('Мэрия',mayorStatus()+card('coin','Казна · '+funds.bank+' монет','В минуту +'+funds.income+' от домов, бизнеса и работающих семей, −'+funds.maintenance+' на содержание. До 60 минут за одно отсутствие.','Собрать','collect',!funds.bank)+'<div class="mayor-stats">'+[[n.residents,'Семьи'],[n.pets,'Питомцы'],[s.town.roads?.length||0,'Новые улицы']].map(([value,label])=>'<div><strong>'+value+'</strong><span>'+label+'</span></div>').join('')+'</div>'+
 card('house','Адреса города','Здания и семьи · управление и перенос','Открыть','plan')+
 card('paw','Приёмная','Запросы семей и оплата услуг','Заявки','population')+
 card('map','Транспорт','Машины жителей, цели и маршруты','Открыть','transport')+
 card('train','Работают '+work.jobs.size+' из '+n.residents,'Свободных мест · '+(work.capacity-work.jobs.size)+' · участков в развитии · '+(s.town.zones?.length||0),'Районы','districts')+
 card('map','Свободная карта','Перемещай карту за пределы квартала. Земля открывается бесплатно.','В центр','centerCity'),'mayor');
}
function openTransport(){
 if(view!=='city'){go('city');if(!world?.townScene?.ready){toast('Подожди загрузки города и открой транспорт в мэрии');return}}
 const rows=world?.streetLife?.snapshot()||[],all=new Map(sites(s.town).map(p=>[p.id,p]));
 const active=rows.filter(q=>q.moving).length,parked=rows.filter(q=>q.parked).length,queued=rows.filter(q=>q.queued).length,signals=world?.residentTraffic?residentTrafficSignals(world.residentTraffic):[];
 const list=rows.map(q=>{
  const home=all.get(q.homeId),goal=all.get(q.goalId),route=q.path?.length>1;
  return card('map',esc(home?.resident?.name||'Житель')+' · '+esc(q.label),esc(goal?townLabel(goal):q.goal||'Нет маршрута'),route?'Маршрут':'',route?'commute:'+q.homeId:'');
 }).join('');
 modal('Транспорт','<div class="mayor-stats">'+[[rows.filter(q=>q.at).length,'Машины'],[active,'В пути'],[parked,'Стоянка']].map(([n,label])=>'<div><strong>'+n+'</strong><span>'+label+'</span></div>').join('')+'</div><div class="notice">Ожидают проезда или стоянки: '+queued+' · регулируемых перекрёстков: '+signals.length+'</div><p class="sub">Цели и состояние поездок видимых семей на момент открытия. Нажми «Маршрут», чтобы увидеть путь на карте.</p>'+ (list||'<p class="sub">Нет доступных поездок.</p>')+'<button class="secondary full" data-action="transport">Обновить</button><button class="secondary full" data-action="mayor">В мэрию</button>','transport');
}
function openPlan(){
 const list=sites(s.town).filter(p=>p.kind!=='vacant'),archive=removedLots(s.town);
 const removed=archive.length?'<h3>Архив снесённых зданий</h3><p class="sub">Уровни и семьи сохранены. Восстанови здание на прежнем месте, если участок свободен и дорога доступна.</p>'+archive.map(p=>card(projects[p.kind]?.[1]||'house',townLabel(p),esc(p.resident?.name||'Уровень '+p.level),'Восстановить','restoreLot:'+p.id,!!s.town.delivery)+'<button class="secondary full" data-action="restoreMove:'+esc(p.id)+'" '+(s.town.delivery?'disabled':'')+'>Восстановить по новому адресу</button>').join(''):'';
 modal('Адреса города',list.reverse().map(p=>card(projects[p.kind]?.[1]||'house',townLabel(p),p.resident?esc(p.resident.name)+' и '+esc(p.resident.pet.name):'Уровень '+p.level,'Управление','manageLot:'+p.id)).join('')+removed,'mayor');
}
function familyCard(p,detail=false){
 const r=p.resident,j=requestFor(s.town,p,Date.now());
 const msg=j.wait?'Спасибо за помощь! Следующая заявка в '+new Date(p.nextVisit).toLocaleTimeString('ru-RU'):j.text+' · '+projects[j.kind][0];
 const action=j.wait?'':j.available?j.verb+' · +'+j.reward:'Построить';
 return card(r.pet.species,esc(r.name)+' и '+esc(r.pet.name),msg,detail?action:'Дом',detail?(j.available?'serve:'+p.id:'plan'):'lot:'+p.id);
}
function openPopulation(kind=''){
 const plots=sites(s.town).filter(p=>p.resident&&(!kind||requestFor(s.town,p,Date.now()).kind===kind));
 plots.sort((a,b)=>(a.nextVisit||0)-(b.nextVisit||0));
 modal(kind?projects[kind][0]:'Семьи и заявки','<button class="secondary full" data-action="clients:'+kind+'">Обновить заявки</button>'+(plots.map(p=>familyCard(p,true)).join('')||'<p class="sub">Сейчас нет заявок на эту услугу.</p>')+'<button class="secondary full" data-action="mayor">В мэрию</button>','mayor');
}
function openCoreLot(p){
 const own=p.kind==='player'||p.kind==='home2',destination=destinations[p.kind];
 const html='<p class="sub">Исходный адрес · '+(!own?'уровень '+p.level+' · ':'')+(own?'Дом и питомцы сохраняются при переносе.':'Улучшения и услуги сохраняются при переносе.')+'</p>'+
 card(own?'house':'map',own?'Дом и жильцы':'Открыть локацию',own?'Интерьер и прогресс питомцев не зависят от места на карте.':'Городская служба','Открыть',destination)+
 card('map','Перенести','Выбери новое место рядом с улицей. Назначение здания не изменится.','Выбрать','move:'+p.id,!!s.town.delivery)+
 (own?card('house','Улучшить дом','Внутренние улучшения и мебель','Открыть','manageHouse:'+destination):card('train','Улучшить','Повышает уровень городской службы',60*p.level+' монет','improve:'+p.id,s.coins<60*p.level))+
 card('map','Найти здание','Показать текущий адрес на карте','Перейти','locate:'+p.id)+
 '<div class="notice">Этот адрес необходим игре. Его можно перенести, но нельзя снести.</div>';
 modal(townLabel(p),html+'<button class="secondary full" data-action="plan">Все адреса</button>','mayor');
}
function inspectHit(action){
 if(typeof action!=='string'){toast('Коснись здания');return}
 const p=sites(s.town).find(q=>action==='city:lot:'+q.id||action==='lot:'+q.id||action==='city:'+destinations[q.kind]||action===destinations[q.kind]);
 if(!p||p.kind==='vacant'){toast('Коснись здания');return}
 world.hidePlan();setTool(null);openLot(p.id,true);
}
function openLot(id,manage=false){
 const p=sites(s.town).find(q=>q.id===id);if(!p)return;
 if(destinations[p.kind]){if(!manage)return go(destinations[p.kind]);return openCoreLot(p)}
 let html='<p class="sub">'+(p.door?'Новый район':'Старый район')+(p.level?' · уровень '+p.level:'')+' · '+s.coins+' монет</p>';
 if(p.kind==='vacant')return;
 {
  const [,symbol,,desc]=projects[p.kind];
  const work=employment(s.town);
  if(p.resident){
   const trip=work.jobs.get(id),live=world?.residentTrip(id);
   const destination=live?sites(s.town).find(q=>q.id===live.goalId):trip?.destination;
   const detail=live?(destination?townLabel(destination):live.goal||'Поиск маршрута'):(trip?townLabel(trip.destination)+' · '+Math.round(trip.length)+' м':'Соедини дом с местом работы');
   const hasRoute=live?.path?.length>1||(!live||live.phase==='home')&&!!trip;
   html+=familyCard(p,true)+card('train',esc(live?.label||(trip?'Рабочий маршрут':'Ищет работу')),esc(detail),hasRoute?'Маршрут':'','commute:'+id);
  }
  else if(p.kind!=='avenue')html+=card(symbol,desc,'',p.kind==='hall'?'В мэрию':'Заявки',p.kind==='hall'?'mayor':'clients:'+p.kind);
  if(!p.resident){
   const staff=[...work.jobs.values()].filter(job=>job.destination===p).length;
   if(staff||work.free.has(p))html+='<p class="sub">Сотрудники · '+staff+' из '+(staff+(work.free.get(p)||0))+'</p>';
  }
  const visit={garden:'park',inn:'hotel',market:'shop',clinic:'vet',nursery:'adopt'}[p.kind];
  if(visit)html+=card(symbol,'Для своего питомца','','Открыть',visit);
  html+=card('train','Улучшить',p.kind==='avenue'?desc:'Повышает оплату услуг',60*p.level+' монет','improve:'+id,s.coins<60*p.level);
  html+=card('map','Найти здание','Показать на карте','Перейти','locate:'+id);
  if(p.kind!=='avenue')html+=card('map','Перенести','Сохраняет уровень и жильцов','Выбрать','move:'+id);
  if(p.kind!=='avenue')html+=card('x','Снести','Здание и данные жильцов отправятся в архив. Можно попытаться восстановить его позже.','Продолжить','askDemolish:'+id,!!s.town.delivery);
 }
 modal(townLabel(p),html+'<button class="secondary full" data-action="plan">Все адреса</button>','mayor');
}
function askDemolish(id){
 const p=sites(s.town).find(q=>q.id===id);
 if(!p||destinations[p.kind]||['vacant','avenue'].includes(p.kind)){toast('Этот адрес нельзя снести');return}
 if(s.town.delivery){toast('Дождись завершения выезда');return}
 const family=p.resident?'<p>Семья '+esc(p.resident.name)+' и питомец '+esc(p.resident.pet.name)+' временно исчезнут из активного населения, но их данные останутся в архиве.</p>':'<p>Городские услуги и рабочие места этого здания станут недоступны.</p>';
 modal('Снести «'+townLabel(p)+'»?','<div class="notice">'+family+'<p>Уровень здания сохраняется. Монеты не возвращаются. Восстановление возможно, только если старое место свободно и доступно по дороге.</p></div><button class="danger full" data-action="demolishLot:'+esc(id)+'">Подтвердить снос</button><button class="secondary full" data-action="manageLot:'+esc(id)+'">Отмена</button>','mayor');
}
function changeArchive(id,restore){
 budget(s.town,Date.now());
 const result=restore?restoreLot(s,id):destroyLot(s,id);
 if(!result.ok){toast(result.reason==='essential-lot'?'Этот адрес необходим игре':result.reason==='active-delivery'?'Дождись завершения выезда':restore?'Старое место занято или не связано с улицей. Архив сохранён.':'Не удалось снести здание');return}
 undoRoad=null;save();if(view==='city')rebuild();else updateWallet();toast(restore?'Здание восстановлено':'Здание снесено, данные сохранены в архиве');openPlan();
}
let blueprint=null,undoRoad=null;
const districtTools={housing:['Жилая зона','house','Дома и семьи'],shops:['Торговая зона','shop','Рабочие места'],edit:['Правка улиц','map','Изменить или снести'],inspect:['Редактировать здания','house','Выбрать на карте']};
function chooseTool(){
 if(!world?.townScene?.ready){toast('Подожди загрузки города');return}
 const tile=(key,[name,symbol,note])=>'<button class="action" data-action="tool:'+key+'"><span class="ico">'+icon(symbol)+'</span>'+name+'<small>'+note+'</small></button>';
 const tools={avenue:['Дорога','map','По длине'],...districtTools};
 modal('Строительство','<p class="sub">Сначала проведи улицу. Отметь зоны вдоль неё, и жители начнут стройку сами.</p>'+
 '<div class="shortcuts urban-tools">'+Object.entries(tools).map(([k,v])=>tile(k,v)).join('')+'</div>'+
 '<h3>Отдельные здания</h3><div class="shortcuts">'+Object.entries(projects).filter(([k])=>k!=='avenue').map(([k,[name,symbol,cost]])=>tile(k,[name,symbol,cost+' мон.'])).join('')+button('Адреса','','plan')+'</div>','build');
}

function framePoint(p,width){
 const orb=world.cityOrbit();
 world.followPet=false;world.focus.set(p.x,.14,p.z);
 world.angle=world.targetAngle=-.26;
 world.setPinch(width/(2*Math.tan(world.camera.fov*Math.PI/360)*Math.min(1,world.camera.aspect)*orb.distance));
 world.updateCamera(0);
}
function setTool(kind,move,restoreId){
 const entering=!blueprint;
 closeModal();blueprint=kind?{kind,move,restoreId,points:[],curved:true}:null;
 $('#stage').classList.toggle('building',!!kind);
 if(kind==='inspect')world.hidePlan();
 if(kind&&kind!=='inspect'&&entering&&world.townScene){
  const last=s.town.roads?.at(-1)?.path.at(-1);
  if(move||restoreId)framePoint(position((restoreId?removedLots(s.town):sites(s.town)).find(p=>p.id===(restoreId||move))),48);
  else if(Math.hypot(world.focus.x,world.focus.z)>30)world.followPet=false;
  else if(last)framePoint(last,52);
  else if(districtTools[kind]||kind==='avenue')framePoint({x:gridRadius(s.town)*12+19,z:0},52);
 }
 renderContext();
}
function renderBuild(){
 const b=blueprint;if(b.kind==='inspect'){$('#context').innerHTML='<div class="draft"><div><strong>Редактировать здания</strong><span>Коснись фасада здания, чтобы открыть управление.</span></div><div class="buildbar"><button class="secondary" data-action="leaveBuild">Выйти</button><button class="secondary" data-action="chooseTool">Сменить</button><button class="secondary" data-action="plan">Адреса</button></div></div>';return}
 const edit=b.kind==='edit',road=b.kind==='avenue'||b.redraw,n=b.points.length;
 const plan=b.plan=b.restoreId?{...design(s.town,{kind:b.kind,point:b.point}),cost:0}:design(s.town,b);
 let hint=plan.error||'Фасад обращён к улице',confirm=b.move?'Перенести':b.restoreId?'Восстановить':'Строить · '+plan.cost;
 if(edit){
  if(!b.part)hint='Коснись улицы между перекрёстками';
  else if(b.redraw&&n<2)hint=n?'Задай новый путь от жёлтой точки':'Укажи новое начало';
  else if(!plan.error){
   hint=(b.part.source==='base'?'Исходная улица · ':'')+Math.round(b.part.selected.length)+' м · '+(plan.lost||plan.isolated?'Без работы '+plan.lost+' · без ветврача '+plan.isolated:'Доступ сохранён');
   confirm=b.redraw?'Заменить · '+plan.cost:'Снести';
  }
 }else if(road){
  if(!n)hint='Коснись карты для начала улицы';
  else if(!plan.error)hint=Math.round(plan.length)+' м · '+(plan.connected?'Есть соединение':'Отдельная улица');
 }else if(plan.lots){
  hint=b.kind==='housing'?'Заселение при наличии работы':'Нужны семьи в радиусе 120 м по дороге';
  confirm='Выделить · '+plan.lots.length;
 }
 const button=(cmd,title,style='secondary')=>'<button class="'+style+'" data-action="'+cmd+'">'+title+'</button>';
 $('#context').innerHTML='<div class="draft"><div><strong>'+(b.restoreId?'Восстановить '+townLabel(removedLots(s.town).find(p=>p.id===b.restoreId)):b.move?townLabel(sites(s.town).find(p=>p.id===b.move)):(projects[b.kind]||districtTools[b.kind])[0])+'</strong><span>'+hint+'</span></div>'+
 '<div class="buildbar">'+button('leaveBuild','Выйти')+button('chooseTool','Сменить')+
 (road?'<button class="secondary" data-action="bend" aria-pressed="'+b.curved+'">'+(b.curved?'Дуга':'Угол')+'</button>':'')+
 (edit&&b.part&&!b.redraw&&!plan.error?button('redraw','Изменить'):'')+
 (edit&&!b.part&&undoRoad?button('restoreRoad','Вернуть улицу'):'')+
 (n||b.point||b.part?'<button class="secondary" data-action="undoPoint" aria-label="Отменить точку">↶</button>':'')+
 (plan.error?'':button('confirmBuild',confirm,edit&&!b.redraw?'danger':'primary'))+'</div></div>';
 world.showPlan(b);
}
function selectPoint(e){
 const b=blueprint;if(b.kind==='inspect')return inspectHit(world.getHit(e));const point=world.groundAt(e);
 if(!point)return;
 if(b.kind==='edit'&&!b.redraw){
  b.part=section(s.town,point);
  if(!b.part)toast('Коснись действующей улицы');
 }else if(b.kind==='avenue'||b.redraw){
  const p=snap(b.redraw?{...s.town,roads:b.part.keep,baseRoadCuts:b.part.baseRoadCuts}:s.town,point);
  const trial=design(s.town,{...b,points:[...b.points,p]});
  if(b.points.length&&trial.error)return toast(trial.error);
  b.points.push(p);
 }else b.point=point;
 renderBuild();
}
function confirmBuild(){
 const b=blueprint;if(!b||!b.plan||b.plan.error)return;
 const t=s.town,old=t.roads,oldCuts=t.baseRoadCuts;
 budget(t,Date.now());
 const result=b.restoreId?restoreLot(s,b.restoreId,b.point):construct(s,b);
 if(!result.ok)return toast(result.reason==='insufficient-coins'?'Не хватает монет':'Проверь место строительства');
 undoRoad=b.kind==='edit'?{old,oldCuts,current:s.town.roads,currentCuts:s.town.baseRoadCuts,cost:result.cost}:null;
 if(b.move||b.restoreId){world.hidePlan();setTool(null);townAction(result);if(b.restoreId)toast('Здание восстановлено по новому адресу');return}
 blueprint={kind:b.kind,points:[],curved:b.curved};
 townAction(result);
 if(b.plan.lots)toast(t.zones.slice(-b.plan.lots.length).find(q=>q.wait)?.wait||'Зона выделена · строительство начнётся автоматически');
 else if(b.kind==='edit')toast(b.redraw?'Маршруты обновлены':'Участок улицы снесён');
 else if(b.kind==='residence'){
  const family=t.frontages.at(-1).resident;
  toast('Новосёлы · '+family.name+' и '+family.pet.name);
 }
}

function openDispatch(){
 const t=s.town,job=t.delivery;
 const cards=job?[job]:dispatchOptions(t);
 modal('Городские выезды','<p class="sub">Ближайшая служба едет к семье по улицам города. Короткий маршрут приносит больше монет. Выполнено выездов · '+(t.completedTrips||0)+'</p>'+
 cards.map(j=>card('paw',esc(j.pet)+' · '+j.title,townLabel({kind:j.source})+' · '+Math.round(j.length)+' м · '+j.seconds+' с · +'+j.reward+' монет',job?'На карте':'Отправить',job?'track':'dispatch:'+j.homeId)).join('')+
 (cards.length?'':'<p>Соедини дома и службы дорогами.</p>'),'dispatch');
}
function trackTrip(){
 const j=s.town.delivery;if(!j||!world.townScene)return;
 closeModal();
 focusPath(j.path);
}
function focusPath(path){
 const xs=path.map(p=>p.x),zs=path.map(p=>p.z);
 const a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...zs),d=Math.max(...zs);
 framePoint({x:(a+b)/2,z:(c+d)/2},Math.max(28,b-a,d-c)*1.5);
}
let bulletin,zoneSnapshot=[],lastGrowth=0;
function openDistricts(){
 zoneSnapshot=(s.town.zones||[]).slice();
 modal('Развитие районов','<p class="sub">Зелёные зоны дают жильё, синие — рабочие места. Оранжевый участок ждёт связи с другими районами. Убрать зону можно до завершения стройки.</p>'+
 (zoneSnapshot.map((p,i)=>card(p.kind==='market'?'shop':'house',p.kind==='market'?'Зоомагазин':'Жилой дом',p.wait?esc(p.wait):['Участок выделен','Фундамент','Возведение этажей'][p.phase],'На карте','locateZone:'+i)+
 '<button class="secondary full" data-action="cancelZone:'+i+'">Снять зону</button>').join('')||'<p class="sub">Свободных зон пока нет.</p>')+
 '<button class="primary full" data-action="chooseTool">К строительству</button>','districts');
}
function developDistricts(){
 const now=Date.now();
 if(saveStore.issue||now-lastGrowth<2000||!s.town.zones?.length)return;
 lastGrowth=now;
 budget(s.town,now);
 const events=grow(s.town,now);
 if(!events.length)return;
 if(view==='city'){
  rebuild();
  if(tabName==='districts')openDistricts();
  toast(events.at(-1));
 }else save();
}
function nextRequest(){
 const scene=world.townScene,turn=s.town.completedTrips;
 if(bulletin?.scene!==scene||bulletin.turn!==turn)bulletin={scene,turn,options:dispatchOptions(s.town)};
 const list=bulletin.options,j=list[Math.floor(Date.now()/14000)%list.length];
 return j?j.pet+' · '+j.title:'Выезды · нужны дороги';
}
function cityPulse(){
 developDistricts();
 const job=s.town.delivery,el=$('#dispatchHint');
 const done=finishTrip(s.town,Date.now());
 if(done){
  earn(done.reward);inc('service');save();updateWallet();
  toast(done.pet+' · помощь доставлена! +'+done.reward+' монет');
  if(tabName==='dispatch')openDispatch();
 }
 el.hidden=view!=='city'||!!blueprint||!world?.townScene?.ready;
 if(el.hidden)return;
 const msg=job&&!done?job.vehicle+' · '+job.pet+' · '+Math.max(0,Math.ceil((job.finish-Date.now())/1000))+' с':nextRequest();
 if(el.textContent!==msg)el.textContent=msg;
}

function cityCommand(key,arg){
 if(key==='improve')budget(s.town,Date.now());
 switch(key){
  case 'centerCity':closeModal();world.resetCamera();break;
  case 'districts':openDistricts();break;
  case 'transport':openTransport();break;
  case 'locate':{
   const p=sites(s.town).find(q=>q.id===arg);
   if(p){if(view!=='city')go('city');if(world?.townScene?.ready){closeModal();framePoint(position(p),33)}}
   break;
  }
  case 'locateZone':{
   const p=zoneSnapshot[Number(arg)];if(s.town.zones?.includes(p)){closeModal();framePoint(p,36)}else openDistricts();break;
  }
  case 'cancelZone':{
   const list=s.town.zones||[],target=zoneSnapshot[Number(arg)];
   if(list.includes(target)){list.splice(list.indexOf(target),1);rebuild()}
   openDistricts();break;
  }
  case 'commute':{
   const live=world?.residentTrip(arg);
   const path=live?.path?.length>1?live.path:(!live||live.phase==='home')?employment(s.town).jobs.get(arg)?.path:null;
   if(path?.length>1&&view==='city'){closeModal();focusPath(path);world.showPlan({kind:'commute',route:path});setTimeout(()=>{if(!blueprint&&world.planLayer?.name==='commute')world.hidePlan()},8500)}
   break;
  }
  case 'collect':{
   const {bank}=budget(s.town,Date.now());
   if(bank){s.town.bank=0;earn(bank);update()}openMayor();break;
  }
  case 'chooseTool':chooseTool();break;
  case 'tool':setTool(arg);break;
  case 'leaveBuild':world.hidePlan();setTool(null);break;
  case 'redraw':
   blueprint.redraw=true;blueprint.points=[blueprint.part.selected.path[0]];renderBuild();break;
  case 'restoreRoad':
   if(undoRoad&&undoRoad.current===s.town.roads&&undoRoad.currentCuts===s.town.baseRoadCuts&&!s.town.delivery){
    budget(s.town,Date.now());s.town.roads=undoRoad.old;if(undoRoad.oldCuts===undefined)delete s.town.baseRoadCuts;else s.town.baseRoadCuts=undoRoad.oldCuts;s.coins+=undoRoad.cost;undoRoad=null;rebuild();toast('Улица восстановлена');
   }else toast('Сейчас вернуть улицу нельзя');
   break;
  case 'undoPoint':
   if(blueprint.points.length)blueprint.points.pop();
   else if(blueprint.redraw)blueprint.redraw=false;
   else {delete blueprint.part;delete blueprint.point}
   renderBuild();break;
  case 'bend':blueprint.curved=!blueprint.curved;renderBuild();break;
  case 'dispatchMenu':if(s.town.delivery)trackTrip();else openDispatch();break;
  case 'dispatch':if(startTrip(s.town,arg,Date.now())){save();trackTrip();cityPulse()}break;
  case 'track':trackTrip();break;
  case 'confirmBuild':confirmBuild();break;
  case 'plan':if(blueprint){world.hidePlan();setTool(null)}openPlan();break;
  case 'move':{
   if(s.town.delivery)return toast('Дождись завершения выезда');
   const p=sites(s.town).find(p=>p.id===arg);
   if(p){if(view!=='city')go('city');if(world?.townScene?.ready)setTool(p.kind,arg);else toast('Открой город и повтори перенос')}break;
  }
  case 'manageLot':openLot(arg,true);break;
  case 'askDemolish':askDemolish(arg);break;
  case 'demolishLot':if(tabName==='mayor'&&[...$('#modalContent').querySelectorAll('[data-action]')].some(b=>b.dataset.action==='demolishLot:'+arg))changeArchive(arg,false);break;
  case 'restoreLot':changeArchive(arg,true);break;
  case 'restoreMove':{const p=removedLots(s.town).find(q=>q.id===arg);if(p&&!s.town.delivery){if(view!=='city')go('city');if(world?.townScene?.ready)setTool(p.kind,null,arg)}break;}
  case 'manageHouse':go(arg);if(view==='home')openHouses();break;
  case 'improve':if(townAction(upgradeLot(s,arg)))openLot(arg,true);break;
  case 'clients':openPopulation(arg);break;
  case 'serve':{
   const job=serve(s,arg,Date.now());
   if(job){earn(job.reward);inc('service');update();toast('Семья благодарит тебя! +'+job.reward+' монет')}
   openPopulation();break;
  }
  case 'reward':{
   const amount=claimGoal(s);
   if(amount){earn(amount);update();toast('Задание выполнено! +'+amount+' монет')}
   openTasks();break;
  }
  default:return false;
 }
 return true;
}

function townAction(result){if(!result.ok){toast(result.reason==='insufficient-coins'?'Не хватает монет':'Этот участок недоступен');return false}updateWallet();save();if(view==='city')rebuild();toast(result.cost?'Город растёт! −'+result.cost+' монет':'Перенос завершён');return true}
function openPets(){modal('Мои питомцы','<div class="vitals">'+stats.map(([k,a,i])=>'<span>'+icon(i)+a+' '+Math.round(pet().needs[k])+'</span>').join('')+'</div><p class="sub">Друзья живут в домах, гуляют и развиваются вместе с тобой.</p>'+s.pets.map(p=>card(p.species==='cat'?'🐈':'🐕',esc(p.name)+' · ур. '+level(p),esc(p.breed)+' · '+esc(p.trait)+' · '+ageText(p.age)+' · '+esc(status(p)),p.id===s.active?'Настроить':'Выбрать','select:'+p.id)).join('')+'<button class="primary full" data-action="adopt">+ Завести питомца · 180 монет</button>','pets')}
function selectOptions(items,current){return items.map(x=>'<option '+(x===current?'selected':'')+'>'+esc(x)+'</option>').join('')}
function editPet(id=null){let p=s.pets.find(q=>q.id===id),a=p||{species:'cat',name:'',breed:'Домашняя',coat:'Карамельный',trait:'Ласковый',house:s.house,age:.6};modal(p?'Паспорт питомца':'Новый друг','<p class="sub">'+(p?'Возраст условный, питомцы не умирают. Сейчас примерно '+humanAge(p)+' человеческих лет.':'Заведи кошечку или собачку. Можно изменить имя, характер и окраску позже.')+'</p><form class="form" id="petForm"><label>Имя<input name="name" maxlength="24" required placeholder="Как зовут питомца?" value="'+esc(a.name)+'"></label><div class="two"><label>Вид<select name="species" '+(p?'disabled':'')+'><option value="cat" '+(a.species==='cat'?'selected':'')+'>Кошка</option><option value="dog" '+(a.species==='dog'?'selected':'')+'>Собака</option></select></label><label>Порода<select name="breed">'+selectOptions(breeds[a.species],a.breed)+'</select></label></div><div class="two"><label>Окрас<select name="coat">'+selectOptions(coats,a.coat)+'</select></label><label>Характер<select name="trait">'+selectOptions(traits,a.trait)+'</select></label></div><label>Дом<select name="house">'+s.houses.map((h,i)=>h.unlocked?'<option value="'+i+'" '+(a.house===i?'selected':'')+'>'+esc(h.name)+'</option>':'').join('')+'</select></label><button class="primary full" type="submit">'+(p?'Сохранить настройки':'Завести · 180 монет')+'</button></form>','pets');let f=$('#petForm');f.elements.species.onchange=()=>{f.elements.breed.innerHTML=selectOptions(breeds[f.elements.species.value])};f.onsubmit=e=>{e.preventDefault();advanceClock();let m=f.elements,species=p?p.species:m.species.value,name=m.name.value.trim();if(!name){toast('Придумай имя');return}if(!p&&!spend(180))return;let q=p||newPet(species,name,m.breed.value,m.coat.value,m.trait.value,Number(m.house.value));Object.assign(q,{name,breed:m.breed.value,coat:m.coat.value,trait:m.trait.value,house:Number(m.house.value)});if(!p){s.pets.push(q);inc('adopt');toast('Добро пожаловать, '+name+'!')}else toast('Настройки сохранены');s.active=q.id;s.house=q.house;view='home';closeModal();rebuild()}}
const products=[{k:'feeder',i:'🥣',n:'Автокормушка',d:'Кормит питомцев этого дома до 72 часов. Кормление пополняет запас.',c:180},{k:'waterer',i:'💧',n:'Автопоилка',d:'Поддерживает воду до 72 часов. Наполнение миски пополняет запас.',c:150},{k:'bed',i:'🛏',n:'Мягкая лежанка',d:'Обновляет спальное место.',c:90},{k:'toy',i:'🎾',n:'Набор игрушек',d:'Украшает комнату и добавляет радость.',c:80}];
function openShop(){modal('Магазин заботы','<p class="sub">Покупки действуют в доме «'+esc(house().name)+'».</p>'+products.map(p=>card(p.i,p.n,p.d+(house()[p.k]&&['feeder','waterer'].includes(p.k)?' Осталось: '+Math.ceil(remainingDeviceHours(house(),p.k,lastTick))+' ч.':''),house()[p.k]?'Куплено':p.c+' монет','buy:'+p.k,house()[p.k])).join('')+'<button class="secondary full" data-action="clothes">Гардероб</button>','shop')}
function openClothes(){if(emptyHome()){toast('Сначала выбери питомца');return}modal('Гардероб','<p class="sub">Примеряй наряды в 3D-сцене. Уже купленные вещи можно носить снова.</p>'+outfits.map((o,i)=>card(['🐾','🧣','🎀','✨'][i],o,pet().outfit===o?'Сейчас на питомце':'Подходит кошкам и собакам',pet().outfit===o?'Надето':s.inventory.includes(o)?'Надеть':(65+i*15)+' монет','wear:'+i,pet().outfit===o)).join(''),'clothes')}
function openHouses(){let h=house();modal('Мои дома','<p class="sub">Улучшай интерьер, покупай новые дома и переселяй питомцев через их паспорт.</p>'+s.houses.map((q,i)=>card('🏡',esc(q.name)+' · уровень '+q.level,q.unlocked?s.pets.filter(p=>p.house===i).length+' питомцев · '+(q.feeder?'автокормушка':'обычная миска'):'Открой новый дом за '+(i===1?260:400+i*100)+' монет',q.unlocked?'Выбрать':(i===1?260:400+i*100)+' монет','house:'+i)).join('')+card('🪴','Улучшить '+esc(h.name),'Новая мебель, ковёр, оформление · бесконечные уровни',h.level*100+' монет','upgrade')+card('⌂','Построить следующий дом','Новый адрес для любимцев',400+s.houses.length*100+' монет','newhouse'),'houses')}
const tasks=[{k:'care',i:'♡',n:'Любовь и забота',d:'Выполни 5 действий ухода',nmax:5,r:70},{k:'walk',i:'🌳',n:'Свежий воздух',d:'Посети парк дважды (не чаще раза в минуту)',nmax:2,r:45},{k:'train',i:'★',n:'Умный питомец',d:'Потренируй питомца трижды',nmax:3,r:60},{k:'blocks',i:'▩',n:'Цветные блоки',d:'Набери 150 очков в мини-игре',nmax:150,r:80}];
function openTasks(){resetTasks();modal('Задания',mayorStatus()+'<p class="sub">Новые задания каждый день. Уровни питомцев и домов не ограничены.</p>'+tasks.map(t=>{let v=Math.min(t.nmax,s.tasks.counts[t.k]||0),done=s.tasks.claimed.includes(t.k);return '<div class="card"><span class="icon">'+visualIcon(t.i)+'</span><div class="grow"><h3>'+t.n+'</h3><p>'+t.d+' · '+v+'/'+t.nmax+'</p><div class="taskmeter"><i style="width:'+v/t.nmax*100+'%"></i></div></div><button class="primary" data-action="claim:'+t.k+'" '+(done||v<t.nmax?'disabled':'')+'>'+(done?'Получено':'+'+t.r)+'</button></div>'}).join('')+'<div class="notice">Всего заботы: '+s.lifetime.care+' · Монет заработано: '+s.lifetime.earned+' · Рекорд блоков: '+s.record+'</div>','tasks')}
function hotel(hours){let p=pet(),price=Math.ceil(hours/24)*45;if(p.missing){toast('Сначала найди питомца');return}if(!spend(price))return;p.hotelUntil=Math.max(lastTick,p.hotelUntil)+hours*3600000;p.location='hotel';p.needs.food=100;p.needs.water=100;p.needs.clean=96;p.needs.mood=100;toast('Уход оплачен на '+hours+' ч.');rebuild()}
function exam(){let p=pet();modal('Ветеринарный осмотр','<div class="notice">'+esc(p.name)+': здоровье '+Math.round(p.needs.health)+' из 100. '+(p.needs.health<35?'Нужно лечение и забота.':'Серьёзных проблем нет.')+'</div>'+card('🩺','Лечение','Восстановить здоровье до 100','40 монет','heal')+card('💧','Рекомендации','Вода, корм и регулярные прогулки помогут восстановиться','',''),'vet')}
function actions(cmd){advanceClock();const separator=cmd.indexOf(':'),key=separator<0?cmd:cmd.slice(0,separator),arg=separator<0?undefined:cmd.slice(separator+1);if(cityCommand(key,arg))return;
 if(key==='cityLight'){if(view==='city'&&world){world.setCityTime(world.cityTime==='evening'?'day':'evening');renderContext()}return}
 if(key==='cityLabels'){if(view==='city'&&world){world.setCityLabels(!world.cityLabels);const b=$('#cityLabels');b.setAttribute('aria-pressed',String(world.cityLabels));b.setAttribute('aria-label',world.cityLabels?'Скрыть метки города':'Показать метки города');toast(world.cityLabels?'Метки города включены':'Чистая карта без меток')}return}
 if(key==='quickBall'){startGesture('ball');beginFetch({});return}
 if(key==='zoomIn'||key==='zoomOut'){world.setPinch(world.getZoomScale()*(key==='zoomIn'?.72:1.38));return}
 if(key==='careMenu')return openCare();
 if(key==='places')return openPlaces();
 if(key==='decor')return modal('Мой дом',shortcuts([['Дома','houses'],['Магазин','shopItems'],['Одежда','clothes'],['Питомцы','pets'],['Места','places'],['Помощь','help']]),'decor');
 if(key==='speed')return speedGame();if(key==='hit')return hitPaw(+arg);if(key==='games')return openGames();
 if(key==='pairs')return openPairs();
 if(key==='pair')return flipPair(+arg);
 if(careModes[key])return startGesture(key);if(key==='mayor')return openMayor();if(key==='population')return openPopulation();if(key==='lot')return openLot(arg);
if(key==='help')return modal('Как играть','<p class="sub">Карамелечка — твой маленький живой мир.</p><p class="sub">Версия 0.8.0</p>'+card('🐾','Выбери друга','Коснись питомца, чтобы приблизиться. Повторное касание — погладить.','','')+card('🥣','Уход через предметы','Коснись миски, купалки или лежанки. Выполняй действие пальцем.','','')+card('🌳','Свободная прогулка','Коснись земли, чтобы питомец подошёл туда. Свайп вращает камеру, два пальца меняют масштаб.','','')+card('▩','Зарабатывай и развивайся','Задания и блоки приносят монеты на дом, одежду и новых друзей.','',''),'help');if(['home','home2','city','park','shop','vet','hotel'].includes(key))return go(key);if(key==='pets')return openPets();if(key==='tasks')return openTasks();if(key==='blocks')return openBlocks();if(key==='adopt')return editPet();if(key==='select'){let q=s.pets.find(x=>x.id===arg);if(q){if(q.id===s.active)return editPet(q.id);s.active=q.id;s.house=q.house;view='home';closeModal();rebuild();toast('Выбран '+q.name)}return}if(key==='clothes')return openClothes();if(key==='houses')return openHouses();if(key==='shopItems')return openShop();if(key==='buy'){let p=products.find(q=>q.k===arg);if(p&&!house()[p.k]&&spend(p.c)){house()[p.k]=true;if(arg==='feeder'||arg==='waterer')refillDevice(house(),arg,lastTick);if(arg==='toy'&&pet().house===s.house)pet().needs.mood=clamp(pet().needs.mood+12);save();buildScene();openShop();toast('Куплено: '+p.n)}return}if(key==='wear'){if(emptyHome()){toast('Сначала выбери питомца');return}let o=outfits[+arg];if(!s.inventory.includes(o)){if(!spend(65+Number(arg)*15))return;s.inventory.push(o)}pet().outfit=o;closeModal();s.house=pet().house;view='close';rebuild();toast('Наряд обновлён');return}if(key==='house'){let i=+arg,h=s.houses[i];if(!h.unlocked){if(!spend(i===1?260:400+i*100))return;h.unlocked=true;toast('Новый дом открыт!')}s.house=i;let q=s.pets.find(p=>p.house===i);if(q)s.active=q.id;view='home';closeModal();rebuild();return}if(key==='newhouse'){let price=400+s.houses.length*100;if(!spend(price))return;s.houses.push({name:'Дом № '+(s.houses.length+1),level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:true});save();openHouses();return}if(key==='upgrade'){if(!spend(house().level*100))return;house().level++;save();openHouses();buildScene();toast('Дом улучшен до уровня '+house().level);return}if(key==='find'){let p=pet();p.missing=false;p.location='home';p.needs.mood=clamp(p.needs.mood+30);p.needs.food=clamp(p.needs.food+20);s.house=p.house;view='home';rebuild();toast('Питомец найден и снова дома!');return}if(key==='heal'){if(spend(40)){pet().needs.health=100;pet().needs.mood=clamp(pet().needs.mood+15);inc('heal');closeModal();update();toast('Питомец здоров!')}return}if(key==='exam')return exam();if(key.startsWith('hotel')&&key!=='hotel')return hotel(+key.slice(5));if(key==='return'){pet().hotelUntil=0;pet().location='home';s.house=pet().house;view='home';rebuild();toast('С возвращением!');return}if(key==='claim'){resetTasks();let t=tasks.find(t=>t.k===arg);if(t&&!s.tasks.claimed.includes(arg)&&(s.tasks.counts[arg]||0)>=t.nmax){s.tasks.claimed.push(arg);earn(t.r);save();openTasks();toast('Награда +'+t.r+' монет!')}return}if(key==='restart'){modal('Начать заново?',card('blocks','Текущий раунд завершится','Рекорд и монеты сохранятся','Заново','newblock')+'<button class="secondary full" data-action="blocks">Продолжить</button>','games');return}if(key==='newblock'){s.block=null;save();openBlocks()}}
document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.category){stopGesture();category=b.dataset.category;renderContext();return}if(b.dataset.go)go(b.dataset.go);else if(b.dataset.tab)actions(b.dataset.tab);else if(b.dataset.action)actions(b.dataset.action)});
const shapes=[[[0,0]],[[0,0],[1,0]],[[0,0],[0,1]],[[0,0],[1,0],[2,0]],[[0,0],[0,1],[0,2]],[[0,0],[1,0],[0,1],[1,1]],[[0,0],[0,1],[1,1]],[[0,0],[1,0],[1,1]],[[0,0],[1,0],[2,0],[1,1]],[[0,0],[0,1],[0,2],[1,2]],[[0,0],[1,0],[2,0],[0,1],[1,1],[2,1]],[[0,0],[1,0],[2,0],[3,0]],[[0,0],[0,1],[0,2],[0,3]],[[0,0],[1,0],[2,0],[0,1],[0,2]]],colors=['#ff7658','#39d9a2','#43baff','#fa649d','#ffc642','#a688ff'];
let selected=0,preview=null,drag=null;
function piece(){return {shape:shapes[Math.floor(Math.random()*shapes.length)],color:colors[Math.floor(Math.random()*colors.length)]}}
function makeBlock(){return {board:Array(64).fill(null),pieces:[piece(),piece(),piece()],score:0,combo:0,paid:0,over:false}}
function fits(b,p,x,y){return !!p&&p.shape.every(([dx,dy])=>x+dx>=0&&x+dx<8&&y+dy>=0&&y+dy<8&&!b.board[(y+dy)*8+x+dx])}
function enough(b){return b.pieces.some(p=>p&&Array.from({length:64},(_,i)=>fits(b,p,i%8,Math.floor(i/8))).some(Boolean))}
function place(i,x,y){advanceClock();let b=s.block,p=b.pieces[i];if(b.over||!fits(b,p,x,y)){toast('Блок не помещается');return}p.shape.forEach(([dx,dy])=>b.board[(y+dy)*8+x+dx]=p.color);let points=p.shape.length,rows=[],cols=[];for(let k=0;k<8;k++){if(Array.from({length:8},(_,j)=>b.board[k*8+j]).every(Boolean))rows.push(k);if(Array.from({length:8},(_,j)=>b.board[j*8+k]).every(Boolean))cols.push(k)}for(let r of rows)for(let j=0;j<8;j++)b.board[r*8+j]=null;for(let c of cols)for(let j=0;j<8;j++)b.board[j*8+c]=null;let n=rows.length+cols.length;if(n){b.combo++;points+=n*30+Math.max(0,b.combo-1)*15;toast(n+' линий! +'+points+' очков')}else b.combo=0;b.score+=points;s.lifetime.blocks+=points;inc('blocks',points);s.record=Math.max(s.record,b.score);let payout=Math.floor(b.score/10)-b.paid;if(payout>0){earn(payout);b.paid+=payout}b.pieces[i]=null;if(!b.pieces.some(Boolean))b.pieces=[piece(),piece(),piece()];selected=b.pieces.findIndex(Boolean);b.over=!enough(b);preview=null;save();renderBlocks();if(b.over)toast('Раунд завершён! Рекорд: '+s.record)}
function pieceHtml(p,i){if(!p)return '<div style="width:60px"></div>';let w=Math.max(...p.shape.map(v=>v[0]))+1,h=Math.max(...p.shape.map(v=>v[1]))+1;return '<button class="piece '+(selected===i?'selected':'')+'" data-piece="'+i+'" style="grid-template-columns:repeat('+w+',var(--unit));--c:'+p.color+'" aria-label="Фигура '+(i+1)+'">'+Array.from({length:w*h},(_,k)=>'<i class="'+(p.shape.some(([x,y])=>x===k%w&&y===Math.floor(k/w))?'':'blank')+'"></i>').join('')+'</button>'}
function renderBlocks(){let b=s.block;$('#modalContent').innerHTML='<p class="sub">Заполняй ряды и столбцы. Перетащи фигуру или выбери её и коснись клетки.</p><div class="blockscore"><div><small>Очки раунда</small><strong>'+b.score+'</strong></div><div><small>Личный рекорд</small><strong>'+s.record+'</strong></div><div><small>Монеты</small><strong>'+b.paid+'</strong></div></div><div class="blocks-board" id="board">'+b.board.map((c,i)=>'<button aria-label="Клетка '+(i+1)+'" class="cell '+(c?'filled':'')+'" data-cell="'+i+'" style="--c:'+(c||'#e4eddd')+'"></button>').join('')+'</div><div class="pieces">'+b.pieces.map(pieceHtml).join('')+'</div>'+(b.over?'<div class="notice">Больше нет ходов! Награда уже начислена.</div>':'')+'<button class="secondary full" data-action="'+(b.over?'newblock':'restart')+'">'+(b.over?'Начать новый раунд':'Новый раунд')+'</button>';bindBlock()}
function openBlocks(){if(!s.block)s.block=makeBlock();selected=s.block.pieces.findIndex(Boolean);modal('Карамельные блоки','','blocks');renderBlocks();save()}
function hoverCell(x,y){let b=s.block,p=b?.pieces[selected];document.querySelectorAll('.cell').forEach(el=>{el.classList.remove('preview','invalid');if(!el.classList.contains('filled'))el.style.setProperty('--c','#e4eddd')});if(!p||x===null)return;let valid=fits(b,p,x,y);for(let [dx,dy] of p.shape){let a=x+dx,c=y+dy;if(a>=0&&a<8&&c>=0&&c<8){let el=document.querySelector('[data-cell="'+(c*8+a)+'"]');el?.classList.add(valid?'preview':'invalid');if(valid)el?.style.setProperty('--c',p.color)}}}
function openGames(){
 modal('Игротека',card('blocks','Карамельные блоки','Собирай линии · рекорд '+s.record,'Играть','blocks')+
 card('paw','Найди пару','Запомни расположение шести пар','Играть','pairs')+
 card('ball','Лови лапку','Десять касаний на скорость','Играть','speed'),'games');
}
let memory,round;
function openPairs(){
 const deck=['cat','dog','house','ball','heart','water'];
 const cards=[...deck,...deck];
 for(let i=cards.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]]}
 memory={cards,found:new Set(),up:[],turns:0};
 modal('Найди пару','','pairs');drawPairs();
}
function drawPairs(){
 const m=memory;
 $('#modalContent').innerHTML='<p class="sub">Пары · '+m.found.size/2+' из 6　 Ходы · '+m.turns+'</p><div class="memory">'+m.cards.map((v,i)=>{
  const found=m.found.has(i),open=found||m.up.includes(i);
  return '<button class="'+(found?'found':open?'up':'')+'" data-action="pair:'+i+'" aria-label="'+(open?['Кот','Пёс','Дом','Мяч','Сердце','Вода'][['cat','dog','house','ball','heart','water'].indexOf(v)]:'Карточка '+(i+1))+'" '+(open?'disabled':'')+'>'+icon(open?v:'paw')+'</button>';
 }).join('')+'</div>'+(m.found.size===12?'<button class="primary full" data-action="pairs">Ещё раз · получено 30 монет</button>':'');
}
function flipPair(i){
 const m=memory;if(tabName!=='pairs'||m.up.length===2||m.up.includes(i)||m.found.has(i))return;
 m.up.push(i);
 if(m.up.length===2){
  m.turns++;
  if(m.cards[m.up[0]]===m.cards[i]){
   m.up.forEach(k=>m.found.add(k));m.up=[];inc('pairs');
   if(m.found.size===12)earn(30);
   save();
  }else setTimeout(()=>{if(memory===m&&tabName==='pairs'){m.up=[];drawPairs()}},760);
 }
 drawPairs();
}
function speedGame(){
 round={start:performance.now(),score:0,spot:Math.floor(Math.random()*9)};
 modal('Лови лапку','','speed');drawSpeed();
}
function drawSpeed(){
 const r=round;
 $('#modalContent').innerHTML='<p class="sub">Коснись лапки 10 раз · '+r.score+'/10</p><div class="memory speed">'+Array.from({length:9},(_,i)=>'<button '+(r.spot===i?'class="up" aria-label="Лапка" data-action="hit:'+r.score+'"':'disabled')+'>'+(r.spot===i?icon('paw'):'')+'</button>').join('')+'</div>';
}
function hitPaw(score){
 if(tabName!=='speed'||round.score!==score||score>=10)return;
 if(++round.score<10){round.spot=(round.spot+1+Math.floor(Math.random()*8))%9;return drawSpeed()}
 const seconds=(performance.now()-round.start)/1000,coins=seconds<6?15:8;
 earn(coins);s.town.bestSpeed=Math.min(s.town.bestSpeed||Infinity,seconds);save();
 $('#modalContent').innerHTML='<div class="career">Время · '+seconds.toFixed(2)+' с<br>Рекорд · '+s.town.bestSpeed.toFixed(2)+' с<br>+'+coins+' монет</div><button class="primary full" data-action="speed">Ещё раз</button>';
}
function dropSpot(e){
 const p=s.block.pieces[selected],cells=$('#board').children;
 const r=cells[0].getBoundingClientRect(),step=cells[1].getBoundingClientRect().left-r.left;
 const w=Math.max(...p.shape.map(a=>a[0])),h=Math.max(...p.shape.map(a=>a[1]));
 const x=e.clientX,y=e.clientY-(e.pointerType==='touch'?48:0);
 if(x<r.left-step/2||x>r.left+8.5*step||y<r.top-step/2||y>r.top+8.5*step)return null;
 return [Math.max(0,Math.min(7-w,Math.round((x-r.left-r.width/2)/step-w/2))),Math.max(0,Math.min(7-h,Math.round((y-r.top-r.height/2)/step-h/2)))];
}
function cancelDrag(){
 drag?.ghost?.remove();drag=null;
 if($('#board'))hoverCell(null,null);
}
function bindBlock(){
 document.querySelectorAll('[data-piece]').forEach(el=>{
  el.onpointerdown=e=>{
   if(drag||s.block.over)return;
   selected=+el.dataset.piece;
   document.querySelectorAll('.piece').forEach(b=>b.classList.toggle('selected',b===el));
   drag={id:e.pointerId,x:e.clientX,y:e.clientY};el.setPointerCapture(e.pointerId);
  };
  el.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   if(!drag.ghost&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
   if(!drag.ghost){
    const ghost=drag.ghost=el.cloneNode(true);ghost.removeAttribute('data-piece');ghost.className='piece floating';ghost.inert=true;document.body.append(ghost);
   }
   Object.assign(drag.ghost.style,{left:e.clientX+'px',top:(e.clientY-(e.pointerType==='touch'?48:0))+'px'});
   const spot=dropSpot(e);hoverCell(...(spot||[null,null]));
   drag.ghost.style.opacity=spot?'.23':'.95';
  };
  el.onpointerup=e=>{
   if(drag?.id!==e.pointerId)return;
   const spot=drag.ghost&&dropSpot(e);cancelDrag();
   if(spot)place(selected,...spot);
  };
  el.onpointercancel=el.onlostpointercapture=cancelDrag;
 });
 document.querySelectorAll('[data-cell]').forEach(el=>{
  const i=+el.dataset.cell;
  el.onclick=()=>place(selected,i%8,Math.floor(i/8));
  el.onpointerenter=e=>{if(e.pointerType==='mouse')hoverCell(i%8,Math.floor(i/8))};
 });
 $('#board').onpointerleave=()=>hoverCell(null,null);
}

setInterval(cityPulse,500);rebuild();modelsReady.then(()=>{if(!gesture)buildScene()});if(absent>24)toast('С возвращением! Проверь, как поживают питомцы.');if(s.pets.some(p=>p.missing))toast('Один питомец потерялся. Его можно найти!');
setInterval(()=>{advanceClock();renderPanel();save()},30000);document.addEventListener('visibilitychange',()=>{advanceClock();wasHidden=document.visibilityState==='hidden';if(!wasHidden){simulate(s,{from:lastTick,to:lastTick,offline:false});rebuild()}save()});addEventListener('pagehide',()=>{advanceClock();wasHidden=true;save()});addEventListener('pageshow',e=>{if(e.persisted){advanceClock();wasHidden=document.visibilityState==='hidden';if(!wasHidden){simulate(s,{from:lastTick,to:lastTick,offline:false});rebuild()}save()}});
addEventListener('storage',e=>{if(e.key===SAVE_KEY||e.key===null){if(!saveStore.check())showSaveIssue()}});
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js?v=080',{updateViaCache:'none'}).then(reg=>{reg.update().catch(()=>{});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})})}).catch(()=>{});
