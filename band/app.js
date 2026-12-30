'use strict'
const $=id=>document.getElementById(id),icon=k=>icons[k]||'',a=$('track'),panel=$('panel'),scrollBox=$('scroll')
const roles={drums:['架子鼓','鼓谱','drum','鼓'],vocals:['主唱','歌词谱','mic-vocal','人声'],guitar:['吉他','和弦谱','guitar','吉他'],piano:['键盘','钢琴谱','piano','钢琴']}
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i))
const get=(k,f)=>{try{return JSON.parse(localStorage.getItem('room.'+k))??f}catch{return f}}
const put=(k,v)=>{try{localStorage.setItem('room.'+k,JSON.stringify(v));return true}catch{return false}}
const time=t=>Math.floor(Math.max(t,0)/60)+':'+String(Math.floor(Math.max(t,0)%60)).padStart(2,'0')
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const idx=(arr,t)=>Math.max(0,arr.findLastIndex(r=>r[0]<=t))
let songs,song,role=get('role','guitar'),minus=get('minus',true),rate=1,follow=true,loop=null
let markers=[],items=[],active=-1,sect=-1,tick=-1,raf,toastTimer,pending=null,version=0
function toast(msg){$('toast').textContent=msg;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',2700)}
function modal(title,body){
 panel.querySelector('h2').textContent=title;$('inner').innerHTML=body;panel.showModal();panel.scrollTop=0
}
$('close').onclick=()=>panel.close()
panel.onclick=e=>{if(e.target===panel){let r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close()}}
function list(){
 return songs.map(s=>'<button class="song '+(song===s?'active':'')+'" data-song="'+s.id+'"><img src="'+s.id+'.jpg" alt=""><div><strong>'+s.title+'</strong><small>'+s.artist+'</small></div>'+(song===s?icon('audio-lines'):'')+'</button>').join('')
}
$('choose').onclick=()=>modal('练习曲目',list()+'<button class="sub" id="morePhone">'+icon('qr-code')+'邀请乐手</button>')
document.addEventListener('click',e=>{
 const item=e.target.closest('[data-song]')
 if(item){panel.close();if(item.dataset.song!==song.id){
  if(!ensemble)selectSong(item.dataset.song)
  else if(!noControl())conduct(0,false,false,rate,item.dataset.song)
 }}
 if(e.target.closest('#morePhone'))phone()
})
let roomKey
const invitation=location.origin+location.pathname+location.hash
async function openRoom(){
 const hash=location.hash.slice(1)
 const label=$('notice')
 if(!hash)return
 if(!crypto.subtle||!window.DecompressionStream){
   label.textContent='请用新版 Safari 或 Chrome 打开完整邀请链接。'
   return
 }
 try{
  if(!/^[A-Za-z0-9_-]{43}$/.test(hash))throw new Error('invalid')
  label.textContent='正在打开练习室…'
  const bytes=Uint8Array.from(atob(hash.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0))
  roomKey=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
  songs=await unpack('library')
  document.body.classList.remove('locked')
  $('gate').hidden=true
  selectSong(get('song','love'))
 }catch(e){
  label.textContent=e.name==='OperationError'||e.message==='invalid'?'邀请链接不完整或已失效，请重新复制完整链接。':'未能打开练习室，请检查网络或换用新版浏览器。'
  $('retry').hidden=false
 }
}
$('retry').onclick=()=>location.reload()
window.addEventListener('hashchange',()=>location.reload())
async function unlock(name,signal,progress){
 const res=await fetch('data/'+name+'.bin'+(name==='library'?'?v=7':''),{signal})
 if(!res.ok)throw new Error('HTTP '+res.status)
 const size=+res.headers.get('content-length')
 let bytes
 if(progress&&size&&res.body){
  const reader=res.body.getReader(),chunks=[]
  let n=0
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   chunks.push(value);n+=value.byteLength;progress(Math.min(99,Math.floor(n/size*100)))
  }
  bytes=new Uint8Array(await new Blob(chunks).arrayBuffer())
 }else bytes=new Uint8Array(await res.arrayBuffer())
 return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:new TextEncoder().encode(name)},roomKey,bytes.subarray(12))
}
async function unpack(name){
 const stream=new Blob([await unlock(name)]).stream().pipeThrough(new DecompressionStream('gzip'))
 return new Response(stream).json()
}
function objectURL(body,type){
 return URL.createObjectURL(new Blob([body],{type}))
}
async function phone(){
 modal('邀请乐手','<div id="inviteQr"></div><p>扫码或复制完整链接即可加入。持有链接的人都能打开曲库，请只发给乐队成员。</p><button class="primary" id="copyLink">复制邀请链接</button>')
 $('copyLink').onclick=async()=>{
  try{await navigator.clipboard.writeText(invitation);$('copyLink').textContent='已复制邀请链接'}
  catch{const input=document.createElement('input');input.readOnly=true;input.value=invitation;$('inner').append(input);input.select()}
 }
 const img=new Image()
 img.className='qr';img.alt='练习室邀请二维码'
 $('inviteQr').append(img)
 img.src=await QR.toDataURL(invitation,{width:540,margin:3})
}
let request,loadingAudio=false,failedAudio=false,resume=false,percent=0
const audioCache=new Map()
function indicator(){
 const b=$('play')
 b.setAttribute('aria-busy',String(loadingAudio))
 if(loadingAudio){
  b.textContent=percent?percent+'%':'载入中'
  b.setAttribute('aria-label',resume?'取消自动播放':'载入后播放')
 }else if(failedAudio){
  b.textContent='重试';b.setAttribute('aria-label','重试加载音频')
 }else{
  b.innerHTML=icon(a.paused?'play':'pause');b.setAttribute('aria-label',a.paused?'播放':'暂停')
 }
}
async function source(t=position(),auto=(!a.paused||resume)){
 const serial=++version,name=song.id+'-'+(minus?role:'full')
 request?.abort();request=new AbortController()
 resume=auto;loadingAudio=true;failedAudio=false;percent=0
 pending=t;a.onloadedmetadata=null;a.pause();a.removeAttribute('src');a.load();modes();indicator()
 try{
  let url=audioCache.get(name)
  if(!url){
   const data=await unlock(name,request.signal,n=>{
    if(serial===version&&percent!==n){percent=n;indicator()}
   })
   if(serial!==version)return
   url=objectURL(data,'audio/mpeg')
  }
  audioCache.delete(name);audioCache.set(name,url)
  if(audioCache.size>4){
   const first=audioCache.keys().next().value
   URL.revokeObjectURL(audioCache.get(first));audioCache.delete(first)
  }
  a.defaultPlaybackRate=rate;a.playbackRate=rate;a.preservesPitch=true
  a.onloadedmetadata=()=>{
   if(serial!==version)return
   const pos=pending;pending=null
   if(pos!=null&&pos>0)a.currentTime=pos
   a.playbackRate=rate;update(true)
  }
  a.src=url;a.load();loadingAudio=false;indicator()
  if(resume){resume=false;play()}
 }catch(e){
  if(serial!==version)return
  loadingAudio=false;failedAudio=true;resume=false;indicator()
  toast('音频载入失败，点重试重新载入')
 }
}

$('phone').onclick=phone
function selectSong(id){
 a.pause();song=songs.find(s=>s.id===id)||songs[0];shift=ensemble?(ensemble.plan.shift??0):savedShift(song);if(!ensemble&&pitchContext)syncPitch();put('song',song.id);loop=null;setLoop()
 resume=false
 $('songCount').textContent=songs.length;document.title=song.title+' · 同频';$('list').innerHTML=list()
 $('meta').innerHTML='<img src="'+song.id+'.jpg" alt=""><div><div class="titleRow"><h1>'+song.title+'</h1><button id="transpose">升降调</button></div><div class="meters"><b>'+song.artist+'</b><em></em>'+icon('metronome')+Math.round(song.bpm)+' BPM<em></em>4/4<em></em>'+'<span id="liveKey">'+keyName()+' 调</span></div></div>'
 $('transpose').onclick=keyDialog;showKey()
 $('end').textContent=time(song.duration);$('seek').max=song.duration
 $('wave').innerHTML='<defs><linearGradient id="p"><stop id="p1" stop-color="#f35330"/><stop id="p2" stop-color="#c8c9c8"/></linearGradient></defs><path fill="url(#p)" d="'+song.wave.map((v,i)=>'M'+(4*i)+' '+(40-Math.max(5,v*.4))+'h2.6v'+Math.max(10,v*.8)+'h-2.6Z').join('')+'"/>'
 if(!ensemble)source(0);render()
}

function modes(){
 if(ensemble)return
 $('minus').textContent='去'+roles[role][3]
 for(const id of ['full','minus']){
  const on=(id==='minus')===minus;$(id).classList.toggle('active',on);$(id).setAttribute('aria-pressed',on)
  $(id).onclick=()=>{if(!on&&!ensemble){minus=!minus;put('minus',minus);source();if(minus)explain()}}
 }
}
function explain(){if(role==='piano'&&['yellow','sky','airport'].includes(song.id))toast('钢琴声部较弱，两版听感接近')}
function render(){
 $('toast').style.display='none'
 $('roles').innerHTML=Object.entries(roles).map(([id,[name,,symbol]])=>'<button data-role="'+id+'" aria-pressed="'+(id===role)+'" class="'+(id===role?'active':'')+'">'+icon(symbol)+name+'</button>').join('')
 $('heading').textContent=roles[role][1];$('import').hidden=false
 showCapo()
 $('capo').onclick=toggleCapo

 $('sheet').className=role
 score();setFollow(true)
}
$('roles').onclick=e=>{
 const id=e.target.closest('button')?.dataset.role
 if(!id||id===role)return
 role=id;put('role',id)
 if(!ensemble){if(minus)source();else modes()}else announce(ensemble)
 render();if(minus&&!ensemble)explain()
}
function section(t){return idx(song.sections,t)}
function cols(){return scrollBox.clientWidth<610?2:scrollBox.clientWidth<775?3:4}
function score(){
 setPianoView();pianoSetup()
 let h='';markers=[];active=sect=tick=-1
 lines=currentWords()
 lay=align(lines)
 $('import').classList.toggle('ready',!!lines)
 if(role==='vocals'){
  const custom=lines
  let lyrics=custom||song.cues.map((t,i)=>[t,'第 '+(i+1)+' 句'])
  if(!custom)h+='<button class="hint" id="addLyrics">当前显示进唱点，点此导入歌词</button>'
  markers=lyrics.map(([t,text,tokens],i)=>[t,text,false,tokens])
  song.sections.forEach(([t,label])=>{
   if(!markers.some(m=>Math.abs(m[0]-t)<1.5)&&(!custom||/前奏|间奏|尾奏/.test(label)))markers.push([t,label,true])
  })
  markers.sort((a,b)=>a[0]-b[0])
  h+=markers.map(([t,text,inter,tokens],i)=>'<button class="sing" data-i="'+i+'"><time>'+time(t)+'</time><span class="lyric">'+(tokens?tokens.map(([x,w])=>'<span data-word="'+x+'">'+esc(w)+'</span>').join(''):esc(text))+'</span>'+(!custom&&!inter?pitchSVG(t,markers[i+1]?.[0]??song.duration):'')+'<small>'+(!inter?barLabel(t)+(song.id==='jude'&&t>=189.5&&t<423?' · 合唱第 '+(1+Math.floor((barAt(t)-59)/4))+' 轮':''):'段落')+'</small></button>').join('')
 }else{
  h=overview()?pianoOverview():instrumentSheet()
 }
 $('sheet').innerHTML=h;gridSize();if($('retrySheet'))$('retrySheet').onclick=score;items=[...$('sheet').querySelectorAll('button[data-i]')];update(true)
}
$('sheet').onclick=e=>{
 if(e.target.closest('#addLyrics'))return edit()
 const b=e.target.closest('[data-i]')
 if(b){seek(markers[+b.dataset.i][0]);setFollow(true)}
}
function setFollow(value){follow=value;$('follow').setAttribute('aria-pressed',value);if(value)locate(true)}
$('follow').onclick=()=>setFollow(!follow)
for(const evt of ['wheel','touchmove'])scrollBox.addEventListener(evt,()=>{if(follow)setFollow(false)},{passive:true})
function locate(immediate){
 let el=items[active];if(!follow||!el)return
 let y=el.getBoundingClientRect().top-scrollBox.getBoundingClientRect().top+scrollBox.scrollTop
 let top=overview()?Math.max(0,y-.5):Math.max(0,y-Math.max(role==='vocals'?18:45,(scrollBox.clientHeight-el.offsetHeight)*.34))
 scrollBox.scrollTo({top,behavior:immediate||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
}
function liveBpm(){
 if(song.meter){
  const i=barAt(position()),a=Math.max(0,i-1),b=Math.min(song.bars.length-1,i+2)
  return Math.round(60*song.meter.slice(a,b).reduce((n,x)=>n+x,0)/(song.bars[b][0]-song.bars[a][0]))
 }
 return song.id==='sky'&&position()>=307.94?78:Math.round(song.bpm)}
function position(){return ensemble?bandTime(ensemble):pending??(a.currentTime||0)}
function update(force=false){
 if(!markers.length)return
 let t=position()
 if(loop?.b!=null&&!a.paused&&t>=loop.b){a.currentTime=loop.a;t=loop.a;force=true}
 const p=Math.min(1,t/song.duration)
 $('now').textContent=time(t);if(!ensemble||!$('seek').matches(':active'))$('seek').value=t;$('needle').style.left=p*100+'%'
 $('p1').setAttribute('offset',p);$('p2').setAttribute('offset',p)
 let s=section(t)
 const bpm=liveBpm(),sig=beatsIn(barAt(t))+'/4'
 const meter=$('meta').querySelector('.meters')
 if(meter.dataset.bpm!==String(bpm)+sig){
  meter.dataset.bpm=String(bpm)+sig
  meter.innerHTML='<b>'+song.artist+'</b><em></em>'+icon('metronome')+bpm+' BPM<em></em>'+sig+'<em></em>'+'<span id="liveKey">'+keyName()+' 调</span>'
 }
 if(sect!==s){sect=s;$('section').innerHTML=song.sections[s][1]+icon('chevron-down')}
 let i=idx(markers,t+.025)
 if(i!==active||force){
  items[active]?.classList.remove('active');active=i;items[i].classList.add('active');tick=-1;displayPair(i)
  locate(force)
 }
 if(role==='vocals'){
  const tokens=items[i].querySelectorAll('[data-word]')
  if(tokens.length){
   let hot=-1
   for(let j=0;j<tokens.length;j++)if(+tokens[j].dataset.word<=t)hot=j
   if(hot!==tick||force){
    tick=hot
    tokens.forEach((node,j)=>{node.classList.toggle('now-word',j===hot);node.classList.toggle('sung',j<hot)})
   }
  }
  const line=items[i].querySelector('.pitch i')
  if(line)line.style.left=Math.min(100,Math.max(0,100*(t-markers[i][0])/((markers[i+1]?.[0]??song.duration)-markers[i][0])))+'%'
 }else{
  let beat=Math.max(0,Math.min(beatsIn(i)-1,Math.floor((t-markers[i][0])*beatsIn(i)/(endOf(i)-markers[i][0]))))
  conductor(t,i)
  if(tick!==beat){tick=beat;items[i].querySelectorAll('.beats i').forEach((el,j)=>el.classList.toggle('on',j===tick))}
 }
}
function seek(t,keep=false){
 if(ensemble)return bandSeek(t)
 t=Math.max(0,Math.min(song.duration,t))
 if(loop?.b!=null&&!keep&&(t<loop.a||t>=loop.b)){loop=null;setLoop()}
 if(pending!==null)pending=t;else a.currentTime=t
 update(true)
}
$('seek').onchange=e=>{if(ensemble)seek(+e.target.value)}
$('seek').oninput=e=>{if(ensemble)return;if(!follow)setFollow(true);seek(+e.target.value)}
function step(d){
 const b=song.bars,i=idx(b,position()+.03)+d
 seek(i<0?0:i>=b.length?song.duration:b[i][0]);setFollow(true)
}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1)
async function play(){
 if(ensemble)return
 if(pitchContext&&pitchContext.state!=='running')pitchContext.resume().catch(()=>{})
 if(shift&&pitchValue!==shift&&!await syncPitch())return
 if(ensemble)return
 if(a.ended)seek(loop?.a||0)
 try{await a.play()}catch(e){if(e.name!=='AbortError')toast('请再点一次播放')}
}
function toggle(){if(ensemble)return transportBand();
 if(!song)return
 if(failedAudio)return source(position(),true)
 if(loadingAudio){resume=!resume;indicator();toast(resume?'载入后自动播放':'已取消自动播放');return}
 if(a.paused)play();else a.pause()}
$('play').onclick=toggle
function anim(){update();if(!a.paused&&!document.hidden)raf=requestAnimationFrame(anim)}
function changed(){
 if(ensemble)return
 indicator()
 cancelAnimationFrame(raf);if(!a.paused)anim()
}
a.onplay=a.onpause=changed;a.ontimeupdate=()=>update()
a.onended=()=>{if(loop?.b!=null){seek(loop.a,true);play()}else changed()}
a.onerror=()=>{if(!ensemble&&a.hasAttribute('src')){failedAudio=true;audioCache.delete(song.id+'-'+(minus?role:'full'));indicator();toast('音频无法播放，请重试')}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){changed();update(true)}})
document.addEventListener('keydown',e=>{
 if(!song||panel.open||/INPUT|TEXTAREA/.test(e.target.tagName))return
 if(e.code==='Space'){e.preventDefault();toggle()}
 if(e.key==='ArrowLeft')step(-1)
 if(e.key==='ArrowRight')step(1)
})
$('section').onclick=()=>{
 modal('跳转段落',song.sections.map(([t,label],i)=>'<button class="menuBtn '+(i===sect?'active':'')+'" data-t="'+t+'"><time>'+time(t)+'</time>'+label+(i===sect?icon('check'):'')+'</button>').join(''))
 $('inner').querySelectorAll('button').forEach(b=>b.onclick=()=>{panel.close();seek(+b.dataset.t);setFollow(true)})
}
$('speed').onclick=()=>{
 if(ensemble&&!ensemble.lead)return
 modal('播放速度',[.5,.65,.75,.85,.9,1,1.1,1.25,1.5].map(r=>'<button class="menuBtn '+(r===rate?'active':'')+'" data-r="'+r+'">'+(r===1?'1.0':r)+'× <small>'+Math.round(liveBpm()*r)+' BPM</small>'+(r===rate?icon('check'):'')+'</button>').join(''))
 $('inner').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(ensemble){panel.close();conduct(position(),ensemble.plan.on,false,+b.dataset.r);return}rate=+b.dataset.r;a.defaultPlaybackRate=a.playbackRate=rate;$('speed').textContent=(rate===1?'1.0':rate)+'×';panel.close()})
}
function setLoop(){
 $('loop').classList.toggle('active',!!loop);$('loop').querySelector('span').textContent=loop&&!loop.b?'设 B':'A–B'
 const r=$('rangeAB');r.style.display=loop?'block':'none'
 if(loop){r.style.left=loop.a/song.duration*100+'%';r.style.width=((loop.b??loop.a)-loop.a)/song.duration*100+'%'}
}
$('loop').onclick=()=>{
 if(ensemble)return
 const t=position()
 if(!loop){loop={a:t};toast('已设 A 点，播放或拖动后再点一次设 B 点')}
 else if(loop.b!=null||t<=loop.a+.4){loop=null;toast('已取消循环')}
 else{loop.b=t;seek(loop.a,true);toast(time(loop.a)+' – '+time(loop.b)+' 循环中，再点一次取消')}
 setLoop()
}
$('import').onclick=edit
$('help').onclick=()=>{
 let hints={
  drums:'鼓谱按八分音符简化。上方叉号为镲，中间为军鼓，下方为底鼓。整小节休止时可等待进鼓。',
  guitar:'默认按原指法弹，每升降一个半音移动一品。降到零品请取下变调夹，继续降调时按新指法弹。点夹位按钮可切换到「不夹」，再点一次恢复自动夹位。变调夹模式上方是相对指法，下方是实际和弦。标准调弦，左至右六弦到一弦。× 不弹，○ 空弦。两和弦各占两拍。数字与 &amp; 表示八分拍位，深色为吉他起音估计。',
  piano:'总览可同时查看至少 20 小节，跟谱时当前行停在顶部。较高的手机竖屏还会放大当前和下一小节。点「放大」切换到逐行大谱，点「20+ 小节」返回总览。上谱表右手，下谱表左手，注意两行各自的谱号。钢琴转写来自钢琴分轨，合奏改编取自人声、吉他等声部与低音。音符和时值经过量化，可能有误。点 XML 可下载双手练习谱。',
  vocals:'播放时高亮当前歌词，带逐字时间的歌词会随拍标出唱到的位置。点「歌词」导入自己的 LRC 或逐行文本。点击句子可从该句练习。'
 }
 if(song.id==='jude')hints[role]+=' 本曲人声弱起，钢琴随后进入。两段桥段各有一小节 2/4。合唱按录音分轮，可用段落菜单直接跳转。'
 modal('练习说明','<strong>'+roles[role][1]+'</strong><p>'+hints[role]+'</p><strong>升降调</strong><p>点歌名旁的「升降调」，每次升降半音。钢琴谱、吉他和弦、原曲和伴奏随调变化。合奏中仅领奏可以改调，退出后恢复个人设置。</p><strong>跟谱与循环</strong><p>谱下歌词按拍分组，长词旁标出起拍。逐句歌词按人声估算分拍，导入逐字时间可以更准。点谱面或段落跳转，左右键切换小节。手动滑动暂停跟谱，点「跟谱」恢复。点 A–B 设置起点，再点设置终点，第三次取消。</p><strong>伴奏</strong><p>「原曲」播放完整录音，「去'+roles[role][3]+'」播放减去当前声部的伴奏。分轨可能有串音，去钢琴仍可能听见合成器。节拍、谱面与进唱时间根据本地录音整理，部分段落有误差。</p>')
}
let resizeTimer
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(song&&!panel.open)score()},150)})
openRoom()
function pitchSVG(t,until){
 if(!song.pitch)return ''
 let seg=song.pitch.slice(Math.round(t/.04998),Math.round(until/.04998))
 if(!seg.length)return ''
 let path=''
 seg.forEach((note,i)=>{if(note)path+='M'+i+' '+Math.max(2,Math.min(36,19+1.3*(song.center-note)))+'h1.08'})
 return '<div class="pitch"><svg preserveAspectRatio="none" viewBox="0 0 '+seg.length+' 38"><path d="'+path+'" stroke="currentColor" stroke-width="3" fill="none"/></svg><i></i></div>'
}

// One private channel per invitation. No song data is published by this transport.
async function connectBand(b){
 const receive=m=>{if(ensemble===b)bandReceive(b,m)}
 if(typeof roomKey==='undefined'){
  const stream=new EventSource('ensemble')
  stream.onopen=()=>{b.online=1;announce(b)}
  stream.onerror=()=>{b.online=0}
  stream.onmessage=e=>{try{receive(JSON.parse(e.data))}catch{}}
  b.send=m=>fetch('ensemble',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m),keepalive:true}).catch(()=>{})
  b.close=()=>stream.close()
  return
 }
 const enc=new TextEncoder(),dec=new TextDecoder()
 const secret=Uint8Array.from(atob(location.hash.slice(1).replaceAll('-','+').replaceAll('_','/')+'='),x=>x.charCodeAt(0))
 const baseKey=await crypto.subtle.importKey('raw',secret,'HKDF',false,['deriveBits'])
 const material=new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',salt:enc.encode('tongpin/ensemble/1'),info:enc.encode(location.pathname),hash:'SHA-256'},baseKey,384))
 const topic='tp1/'+Array.from(material.slice(32),x=>x.toString(16).padStart(2,'0')).join('')
 const key=await crypto.subtle.importKey('raw',material.slice(0,32),'AES-GCM',false,['encrypt','decrypt'])
 if(!window.mqtt)await new Promise((resolve,reject)=>{
  const tag=document.createElement('script')
  tag.src='mqtt.min.js';tag.onload=resolve;tag.onerror=reject;document.head.append(tag)
 })
 if(ensemble!==b)return
 const sockets=[],active=new Set(),seen=new Set()
 b.send=async m=>{
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify({...m,stamp:Date.now()})))
  const payload=new Uint8Array(12+body.byteLength)
  payload.set(iv);payload.set(new Uint8Array(body),12)
  for(const c of active)if(c.connected)c.publish(topic,payload,{qos:0,retain:false})
 }
 b.close=()=>{for(const c of sockets)c.end(true);active.clear()}
 for(const uri of ['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt']){
  const c=mqtt.connect(uri,{clientId:'tp'+b.id,clean:true,connectTimeout:8000,keepalive:30,reconnectPeriod:5000,queueQoSZero:false,resubscribe:false,timerVariant:'native'})
  sockets.push(c)
  c.on('connect',()=>c.subscribe(topic,{qos:0},(err,grant)=>{
   if(err||!grant?.length||grant[0].qos>2||ensemble!==b)return
   active.add(c);b.online=active.size;announce(b)
  }))
  c.on('error',()=>{})
  c.on('close',()=>{active.delete(c);b.online=active.size})
  c.on('message',async (ch,pkt,meta)=>{
   if(ch!==topic||meta.retain||pkt.length>3072||pkt.length<30||ensemble!==b)return
   const iv=pkt.subarray(0,12),id=iv.toString('hex')
   if(seen.has(id))return
   try{
    const msg=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,pkt.subarray(12))))
    if(seen.has(id)||Math.abs(Date.now()-msg.stamp)>120000)return
    seen.add(id);if(seen.size>512)seen.delete(seen.values().next().value)
    receive(msg)
   }catch{}
  })
 }
}

let ensemble=null
const monotime=()=>performance.now()/1000
const bandNow=b=>monotime()+b.offset
const bandTime=b=>!b.plan.on?b.plan.from:Math.min(song.duration,b.plan.from+Math.max(0,bandNow(b)-b.plan.at)*b.plan.rate)
const noControl=()=>{if(ensemble&&!ensemble.lead){toast('领奏控制全队进度');return true}return false}
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(9)),x=>x.toString(16).padStart(2,'0')).join('')
function sendBand(b,m){b.send?.({...m,id:b.id,role})}
function team(b){
 return [role,...Array.from(b.people.values(),v=>v.role)]
}
function publish(b,extra={}){
 sendBand(b,{kind:'state',plan:b.plan,players:team(b),...extra})
}
function announce(b){
 if(ensemble!==b)return
 if(b.lead)publish(b)
 else{
  const sent=monotime()
  b.queries.add(sent)
  if(b.queries.size>12)b.queries.delete(b.queries.values().next().value)
  sendBand(b,{kind:'ping',sent,host:b.host,ready:b.samples.length>=2,rtt:b.rtt})
 }
}
function bandReceive(b,m){
 if(!m||m.id===b.id||!Object.hasOwn(roles,m.role)||!/^[a-f0-9]{18}$/.test(m.id))return
 const now=monotime()
 if(b.lead){
  if(m.kind==='ping'&&Number.isFinite(m.sent)&&(!m.host||m.host===b.id)){
   if(m.host===b.id&&m.ready)b.people.set(m.id,{role:m.role,seen:now,rtt:Number.isFinite(m.rtt)?m.rtt:0})
   publish(b,{to:m.id,echo:m.sent,recv:now,sent:monotime()})
  }else if(m.kind==='leave'){b.people.delete(m.id);publish(b)}
  else if(m.kind==='state'&&!m.to&&(m.plan?.on||m.players?.length>1||m.id<b.id)&&!b.people.size&&!b.plan.on){
   // A second conductor can switch to following an established session.
   b.conflict=now
  }
  return
 }
 if(b.host&&b.host!==m.id)return
 if(m.kind==='end'&&b.host===m.id){leaveBand('领奏已结束合奏');return}
 const p=m.plan
 if(m.kind!=='state'||!p||!songs.some(s=>s.id===p.song)||!Number.isInteger(p.rev)||!Number.isFinite(p.at)||!Number.isFinite(p.from)||!(p.rate>=.5&&p.rate<=1.5)||typeof p.on!=='boolean'||(p.shift!==undefined&&!validShift(p.shift)))return
 if(m.to===b.id&&b.queries.has(m.echo)&&Number.isFinite(m.recv)&&Number.isFinite(m.sent)){
  b.queries.delete(m.echo)
  const rtt=now-m.echo-(m.sent-m.recv)
  if(rtt<0||rtt>4)return
  const offset=((m.recv-m.echo)+(m.sent-now))/2
  b.samples=b.samples.filter(s=>now-s.t<24)
  b.samples.push({t:now,rtt,offset})
  const best=b.samples.reduce((a,c)=>a.rtt<c.rtt?a:c)
  b.offset=best.offset;b.rtt=best.rtt;b.host=m.id
  if(b.samples.length<=2)setTimeout(()=>announce(b),90)
 }
 if(!b.host||p.rev<b.plan.rev)return
 b.last=now
 if(Array.isArray(m.players))b.roster=m.players.filter(k=>Object.hasOwn(roles,k)).slice(0,32)
 if(p.rev>b.plan.rev||b.lost){
  // A key-only revision must not restart the count-in, playback clock or queued clicks.
  const same=!b.lost&&b.plan.rev>=0&&['song','from','rate','on','count','at'].every(k=>b.plan[k]===p[k])
  b.lost=false
  if(same){b.plan=p;refreshKey(p.shift??0);renderLobby(b)}
  else applyPlan(b,p)
 }
}
function bandGrid(){
 const grid=[]
 song.bars.forEach(([t],i)=>{
  const beats=beatsIn(i)
  let dt=((song.bars[i+1]?.[0]??song.duration)-t)/beats
  if(i===song.bars.length-1&&i>0)dt=(t-song.bars[i-1][0])/beatsIn(i-1)
  for(let j=0;j<beats;j++)if(t+j*dt<song.duration)grid.push({t:t+j*dt,j,beats,dt})
 })
 return grid
}
function timeline(b,plan){
 const first=b.grid.findIndex(x=>x.t>=plan.from-.002)
 if(first<0||!plan.on)return []
 const ticks=b.grid.slice(first)
 if(plan.count){
  const x=ticks[0]
  for(let k=1;k<=4;k++)ticks.unshift({t:x.t-k*x.dt,j:4-k,beats:4,count:true})
 }
 return ticks.map(x=>({...x,due:plan.at+(x.t-plan.from)/plan.rate}))
}
function clearClicks(b){
 for(const node of b.clicks)try{node.stop()}catch{}
 b.clicks.clear()
}
function scheduleClicks(b){
 if(ensemble!==b||!b.plan.on||b.lost)return
 const ctx=b.ctx,now=bandNow(b)
 if(ctx.state!=='running')return
 const delay=Math.min(.2,(ctx.outputLatency||0)+(ctx.baseLatency||0))
 while(b.next<b.events.length&&b.events[b.next].due<now+.18+delay){
  const ev=b.events[b.next++]
  if(ev.due<now-.03||b.silent)continue
  const start=ctx.currentTime+Math.max(.001,ev.due-now-delay)
  const o=ctx.createOscillator(),g=ctx.createGain()
  o.type='sine';o.frequency.value=ev.j===0?1540:980
  g.gain.setValueAtTime(.0001,start)
  g.gain.exponentialRampToValueAtTime(ev.j===0 ? .4 : .27,start+.0018)
  g.gain.exponentialRampToValueAtTime(.0001,start+.048)
  o.connect(g);g.connect(ctx.destination);b.clicks.add(o)
  o.onended=()=>{b.clicks.delete(o);o.disconnect();g.disconnect()}
  o.start(start);o.stop(start+.052)
 }
}
function applyPlan(b,p){
 clearClicks(b)
 b.plan=p;rate=p.rate
 $('speed').textContent=(rate===1?'1.0':rate)+'×'
 if(song.id!==p.song){selectSong(p.song);b.grid=bandGrid()}else refreshKey(p.shift??0)
 b.events=timeline(b,p);b.next=0;b.phase=-1;b.finished=false
 if(p.on&&panel.open&&$('bandRoster'))panel.close()
 setFollow(true);update(true);drawBand(b);scheduleClicks(b)
}
function conduct(from,on,count=false,speed=rate,id=song.id){
 const b=ensemble
 if(!b?.lead)return
 const p={song:id,shift:id===song.id?shift:savedShift(songs.find(s=>s.id===id)),from,rate:speed,on,count,at:monotime(),rev:b.plan.rev+1}
 if(on){
  const x=b.grid.find(q=>q.t>=from-.002)
  const lead=b.local ? .32 : Math.min(2.8,Math.max(1.15,...Array.from(b.people.values(),row=>row.rtt*.7+.3)))
  p.at+=lead+(count&&x?(x.dt*4-(x.t-from))/speed:0)
 }
 applyPlan(b,p);broadcastPlan(b,p)
}
function broadcastPlan(b,p){
 publish(b)
 for(const ms of [180,580])setTimeout(()=>{if(ensemble===b&&b.plan===p)publish(b)},ms)
}
function transportBand(){
 const b=ensemble
 if(!b)return
 if(b.conflict)return bandDialog()
 if(b.ctx.state!=='running')b.ctx.resume().catch(()=>{})
 if(!b.lead)return bandDialog()
 if(b.plan.on)conduct(bandTime(b),false)
 else{
  if(!b.online)return bandDialog()
  if(panel.open)panel.close()
  conduct(bandTime(b)>=song.duration-.05?0:bandTime(b),true,true)
 }
}
function bandSeek(t){
 if(noControl())return
 const b=ensemble
 conduct(Math.max(0,Math.min(song.duration,t)),b.plan.on&&t<song.duration)
}
function drawBand(b){
 const p=b.plan,now=bandNow(b)
 while(b.phase+1<b.events.length&&b.events[b.phase+1].due<=now)b.phase++
 const ev=b.events[b.phase],run=p.on&&!b.finished
 let status=!b.online?'连接中':!b.lead&&!b.host?'等待领奏':b.lost?'正在重连':run?(ev?.count?'预备 '+(ev.j+1):!ev?'准备起拍':'第 '+(barAt(position())+1)+' 小节'):b.finished?'已结束':'已就位'
 if(b.ctx.state!=='running')status='点此开声'
 const n=b.lead?team(b).length:b.roster.length
 const mark=[status,ev?.j,ev?.beats,n,b.silent,run,b.online].join()
 if(mark===b.mark)return
 b.mark=mark
 for(const btn of document.querySelectorAll('.jamButton')){
  btn.classList.add('joined')
  btn.querySelector('span').textContent=(b.lead?'领奏':'合奏')+' · '+n
 }
 $('beatText').textContent=status
 $('beatDots').innerHTML=repeatN(ev?.beats||4,j=>'<i class="'+(j===ev?.j?'hit':'')+'"></i>')
 $('beatBox').classList.toggle('prep',!!ev?.count&&run)
 $('play').innerHTML=icon(b.lead?(run?'pause':'play'):'radio')
 $('play').setAttribute('aria-label',b.lead?(run?'暂停合奏':'开始合奏'):'查看合奏成员')
 $('sound').innerHTML=icon(b.silent?'volume-x':'metronome')
 $('sound').setAttribute('aria-pressed',String(!b.silent))
 $('sound').setAttribute('aria-label',b.silent?'打开本机节拍器':'关闭本机节拍器')
}
function frameBand(b){
 if(ensemble!==b)return
 if(b.plan.on&&!b.lost){
  if(bandTime(b)>=song.duration&&!b.finished){
   b.finished=true
   if(b.lead)conduct(song.duration,false)
  }
  if(!b.finished)update()
 }
 drawBand(b)
 b.raf=requestAnimationFrame(()=>frameBand(b))
}
function watchBand(b){
 const now=monotime()
 for(const [id,row] of b.people)if(now-row.seen>10)b.people.delete(id)
 if(!b.lead&&b.host&&now-b.last>10&&!b.lost){
  const from=bandTime(b)
  b.plan={...b.plan,from,on:false};b.lost=true;b.samples=[];clearClicks(b)
  toast('领奏连接中断，已暂停同步')
 }
 if(b.conflict&&now-b.conflict>6)b.conflict=false
 if(b.lost&&now-b.last>16){b.host=null;b.roster=[role];b.plan.rev=-1}
 if(now-b.pulse>2.5){b.pulse=now;announce(b)}
 renderLobby(b)
}
async function keepScreen(b){
 if(!navigator.wakeLock||document.hidden||b.wake&&!b.wake.released)return
 try{
  const lock=await navigator.wakeLock.request('screen')
  if(ensemble===b)b.wake=lock
  else lock.release()
 }catch{}
}
function enterBand(lead){
 if(ensemble||!song)return
 const Audio=window.AudioContext||window.webkitAudioContext
 if(!Audio){$('inner').textContent='请使用支持 Web Audio 的浏览器。';return}
 const ctx=new Audio({latencyHint:'interactive'})
 ctx.resume().catch(()=>{})
 const b=ensemble={lead,ctx,id:uid(),local:typeof roomKey==='undefined',people:new Map(),roster:[role],samples:[],queries:new Set(),offset:0,last:0,online:0,grid:bandGrid(),pulse:monotime(),born:monotime(),plan:{shift,rev:lead?1:-1,from:0,song:song.id,rate,on:false,at:0},events:[],phase:-1,clicks:new Set(),oldRate:rate}
 a.muted=true;a.pause();syncPitch();showKey();version++;a.onloadedmetadata=null
 if(typeof request!=='undefined'){request?.abort();resume=false;loadingAudio=false;failedAudio=false}
 a.removeAttribute('src');a.load();pending=null
 loop=null;setLoop();cancelAnimationFrame(raf)
 document.body.classList.add('inBand')
 document.body.classList.toggle('playerOnly',!lead)
 $('seek').disabled=!lead
 for(const k of ['prev','next','speed'])$(k).disabled=!lead
 $('play').setAttribute('aria-busy','false')
 setFollow(true);update(true);bandDialog()
 keepScreen(b);frameBand(b)
 b.scheduler=setInterval(()=>scheduleClicks(b),32)
 b.heartbeat=setInterval(()=>watchBand(b),330)
 connectBand(b).catch(()=>{b.error=true;renderLobby(b)})
 for(const t of [500,950,1700,2600,3900,5300])setTimeout(()=>{if(ensemble===b&&!b.lead)announce(b)},t)
}
function leaveBand(msg='已退出合奏'){
 const b=ensemble
 if(!b)return
 const t=position()
 sendBand(b,{kind:b.lead?'end':'leave'})
 ensemble=null
 clearClicks(b);clearInterval(b.heartbeat);clearInterval(b.scheduler);cancelAnimationFrame(b.raf)
 setTimeout(()=>b.close?.(),350)
 b.ctx.close().catch(()=>{});b.wake?.release().catch(()=>{})
 document.body.classList.remove('inBand','playerOnly')
 for(const k of ['prev','next','speed','seek'])$(k).disabled=false
 for(const btn of document.querySelectorAll('.jamButton')){btn.classList.remove('joined');btn.querySelector('span').textContent='合奏'}
 if(panel.open)panel.close()
 rate=b.oldRate;$('speed').textContent=(rate===1?'1.0':rate)+'×'
 refreshKey(savedShift(song));if(pitchContext)syncPitch();a.muted=false;source(t);changed();update(true);toast(msg)
}
function bandDialog(){
 if(!song)return
 const b=ensemble
 if(!b){
  modal('乐队合奏','<div class="jamPiece"><img src="'+song.id+'.jpg" alt=""><div><strong>'+esc(song.title)+'</strong><small>'+roles[role][0]+' · '+keyName()+' 调 · '+liveBpm()+' BPM</small></div>'+icon('radio')+'</div><p>一人领奏，其他人加入。预备四拍后，各自的谱面同步滚动，只播放节拍器。</p><button class="primary" id="leadBand">'+icon('metronome')+'发起合奏</button><button class="sub" id="joinBand">'+icon('radio')+'加入合奏</button><div class="jamHint">'+(typeof roomKey==='undefined'?'请用同一台 Mac 的局域网链接。':'请使用同一邀请链接。合奏指令经公共中继加密传输。')+'请保持网页在前台。</div>')
  $('leadBand').onclick=()=>enterBand(true)
  $('joinBand').onclick=()=>enterBand(false)
  return
 }
 modal(b.lead?'合奏 · 领奏台':'合奏 · 乐手','<div class="jamPiece"><img id="bandArt" alt=""><div><strong id="bandTitle"></strong><small id="bandInfo"></small></div>'+icon('radio')+'</div><div id="bandRoster"></div>'+(b.lead?keyControls():'')+'<p id="bandNote"></p><button class="primary" id="bandGo"></button><button class="sub" id="quitBand">'+(b.lead?'结束合奏':'退出合奏')+'</button>')
 if(b.lead)wireKey()
 $('bandGo').onclick=()=>{
  if(b.ctx.state!=='running')b.ctx.resume().catch(()=>{})
  if(b.error||!b.online&&monotime()-b.born>10){leaveBand();enterBand(b.lead);return}
  if(b.conflict){leaveBand();enterBand(false);return}
  if(b.lead){panel.close();transportBand()}else panel.close()
 }
 $('quitBand').onclick=()=>leaveBand()
 renderLobby(b)
}
function renderLobby(b){
 if(!$('bandRoster')||!panel.open||ensemble!==b)return
 const players=b.lead?team(b):b.roster,wait=!b.lead&&(!b.host||b.lost)
 const retry=b.error||(!b.online&&monotime()-b.born>10)
 let note=retry?'同步服务暂时不可用，请检查网络后重试。':b.conflict?'发现另一位领奏，建议加入对方的合奏。':!b.online?'正在连接合奏房间…':wait?'正在等领奏发起合奏。请确认大家打开的是同一份邀请链接。':b.lead?'其他乐手点「合奏」→「加入合奏」。你可以控制起拍、暂停、换歌、速度和升降调。':'跟随领奏的调性和进度。可以随时切换自己的乐器或关闭本机节拍器。'
 if(!b.local&&b.online&&wait&&monotime()-b.born>11)note+=' 如果领奏已在线，请检查设备时间或切换网络。'
 const key=[players.join(),song.id,b.lead,b.plan.rev,note,role].join('|')
 if($('bandRoster').dataset.key===key)return
 $('bandRoster').dataset.key=key
 $('bandTitle').textContent=wait?'等待领奏选曲':song.title
 $('bandArt').src=song.id+'.jpg'
 $('bandInfo').textContent=roles[role][0]+' · '+players.length+' 人'+(wait?'':' · '+keyName()+' 调 · '+(b.plan.on?'合奏中':'已就位'))
 $('bandRoster').innerHTML=Object.entries(roles).map(([r,v])=>{
  const n=players.filter(x=>x===r).length
  return '<div class="'+(n?'present':'')+'">'+icon(v[2])+'<b>'+v[0]+'</b><small>'+(n?(n>1?n+' 人':r===role?'我':r===players[0]?'领奏':'就位'):'等待')+'</small></div>'
 }).join('')
 $('bandNote').textContent=note
 $('bandGo').disabled=!retry&&!b.online&&!b.plan.on
 $('bandGo').textContent=retry?'重新连接':b.conflict?'切换为乐手':b.lead?b.plan.on?'暂停合奏':b.plan.from>0&&b.plan.from<song.duration?'继续合奏':'开始合奏':'查看谱面'
}
for(const btn of document.querySelectorAll('.jamButton'))btn.onclick=bandDialog
$('beatBox').onclick=()=>{if(ensemble?.ctx.state!=='running')ensemble?.ctx.resume();else bandDialog()}
$('sound').onclick=()=>{
 const b=ensemble;if(!b)return
 if(b.ctx.state!=='running'){b.ctx.resume();b.silent=false}
 else b.silent=!b.silent
 if(b.silent)clearClicks(b)
 drawBand(b);toast(b.silent?'本机节拍器已关闭':'本机节拍器已打开')
}
document.addEventListener('visibilitychange',()=>{
 const b=ensemble
 if(!b||document.hidden)return
 keepScreen(b);b.samples=[];b.ctx.resume().catch(()=>{});announce(b);update(true)
})
window.addEventListener('pagehide',()=>{if(ensemble)leaveBand()})

// Keep the media element as the transport clock. The pitch processor changes no durations.
let pitchContext, pitchSource, pitchReady, pitchEffect, pitchValue=0, audioRun=0
function setPitchRoute(n){
 if(!pitchSource||pitchValue===n)return
 pitchSource.disconnect()
 if(!n){
  if(pitchEffect){pitchEffect.disconnect();pitchEffect.onaudioprocess=null;pitchEffect.port?.close();pitchEffect=null}
  pitchSource.connect(pitchContext.destination)
 }else{
  if(!pitchEffect){
   if(pitchContext.audioWorklet){
    pitchEffect=new AudioWorkletNode(pitchContext,'soundtouch-processor',{outputChannelCount:[2]})
   }else{
    // Plain HTTP on a rehearsal LAN doesn't expose AudioWorklet.
    const processor=window.createLocalPitch(pitchContext.sampleRate)
    const params={pitch:[1],playbackRate:[1],pitchSemitones:[n]}
    pitchEffect=pitchContext.createScriptProcessor(2048,2,2)
    pitchEffect.onaudioprocess=({inputBuffer,outputBuffer})=>{
     params.pitchSemitones[0]=pitchValue
     for(let i=0;i<inputBuffer.length;i+=128){
      const stereo=buffer=>[0,1].map(c=>buffer.getChannelData(c).subarray(i,i+128))
      processor.process([stereo(inputBuffer)],[stereo(outputBuffer)],params)
     }
    }
   }
   pitchEffect.connect(pitchContext.destination)
  }
  pitchEffect.parameters?.get('pitchSemitones').setValueAtTime(n,pitchContext.currentTime)
  pitchSource.connect(pitchEffect)
 }
 pitchValue=n
}
async function syncPitch(){
 const run=++audioRun,n=ensemble?0:shift
 try{
  if(!n){setPitchRoute(0);return true}
  if(!pitchContext)pitchContext=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'})
  if(pitchContext.state!=='running')pitchContext.resume().catch(()=>{})
  const file='pitch-processor.js?v=9'
  if(!pitchReady)pitchReady=pitchContext.audioWorklet?pitchContext.audioWorklet.addModule(file):import('./'+file)
  await pitchReady
  if(run!==audioRun)return false
  if(!pitchSource)pitchSource=pitchContext.createMediaElementSource(a)
  setPitchRoute(n)
  return true
 }catch{
  if(run!==audioRun)return false
  pitchReady=null
  a.pause()
  if(pitchSource){pitchSource.disconnect();pitchSource.connect(pitchContext.destination)}
  pitchValue=0
  toast('音频变调未能启动，请重试或恢复原调')
  return false
 }
}

let shift=0
const savedShift=s=>{const n=get('shift.'+s.id,0);return validShift(n)?n:0}
const shiftLabel=n=>n>0?'+'+n:n<0?'−'+(-n):'原调'
const sounding=ch=>shift?transposeChord(ch,shift,keyAt(song,shift)):ch
const currentCapo=()=>capoPlan(song,shift,get('capo.'+song.id,true))
function showCapo(){
 const button=$('capo')
 const {auto,fret,keep}=currentCapo()
 button.hidden=role!=='guitar'
 button.textContent=!auto?'不夹':fret?'夹 '+fret+' 品':'免夹'
 button.setAttribute('aria-pressed',String(auto))
 button.setAttribute('aria-label',auto?'自动夹位，'+button.textContent+'，点按改为不夹':'不夹，点按恢复自动夹位')
 const hint=$('capoHint')
 if(hint){
  hint.hidden=role!=='guitar'&&!ensemble
  const plan=role==='guitar'?{auto,fret,keep}:capoPlan(song,shift,true)
  hint.textContent=!plan.auto?'吉他不夹 · 按实音和弦弹奏':plan.fret?'吉他夹第 '+plan.fret+' 品 · 保持原指法':plan.keep?'吉他取下变调夹 · 保持原指法':'吉他取下变调夹 · 按新指法弹奏'
 }
}
const keyName=()=>pretty(keyAt(song,shift))
const lockedKey=()=>!!ensemble&&!ensemble.lead
function showKey(){
 showCapo()
 const btn=$('transpose')
 btn.disabled=lockedKey()
 btn.classList.toggle('raised',!!shift)
 btn.textContent=lockedKey()?keyName()+' 调 · 跟随':shift?'升降调 '+shiftLabel(shift):'升降调'
 btn.setAttribute('aria-label',(lockedKey()?'跟随领奏':'升降调')+'，当前 '+keyName()+' 调，'+shiftLabel(shift))
 const label=$('liveKey')
 if(label)label.textContent=keyName()+' 调'
 if($('keyPad')){
  $('keyNow').textContent=keyName()+' 调'
  $('keyOrigin').textContent='原调 '+pretty(song.key)+'  ·  '+(shift?shiftLabel(shift)+' 半音':'未变调')
  $('keyDown').disabled=lockedKey()||shift<=-6
  $('keyUp').disabled=lockedKey()||shift>=6
  $('keyReset').disabled=lockedKey()||!shift
 }
}
function keyControls(){
 return '<div id="keyPad"><button id="keyDown" aria-label="降半音">−</button><div aria-live="polite"><b id="keyNow"></b><small id="keyOrigin"></small></div><button id="keyUp" aria-label="升半音">+</button></div><div id="capoHint" aria-live="polite"></div><button id="keyReset">恢复原调</button>'
}
function wireKey(){
 if(!$('keyPad'))return
 $('keyDown').onclick=()=>setShift(shift-1)
 $('keyUp').onclick=()=>setShift(shift+1)
 $('keyReset').onclick=()=>setShift(0)
 showKey()
}
function keyDialog(){
 if(!song||lockedKey())return
 modal('升降调',keyControls()+'<p class="keyHint">'+(ensemble?'全队同步变调。合奏只播放节拍器。':'谱面和伴奏同步变调，速度不变。<br>每首歌单独记忆。')+'</p><button class="primary" id="keyDone">完成</button>')
 wireKey()
 $('keyDone').onclick=()=>panel.close()
}
function refreshKey(n){
 const changed=shift!==n
 shift=n
 showKey()
 if(!changed)return
 if(role==='guitar'||role==='piano'){
  const y=scrollBox.scrollTop
  score()
  if(!follow)scrollBox.scrollTop=y
 }
}
function setShift(n){
 if(!validShift(n)||n===shift||lockedKey())return
 if(ensemble){
  const b=ensemble
  b.plan={...b.plan,shift:n,rev:b.plan.rev+1}
  broadcastPlan(b,b.plan)
  refreshKey(n);renderLobby(b)
 }else{
  put('shift.'+song.id,n)
  refreshKey(n);syncPitch()
 }
}
// A bounded cache keeps the XML, noteheads, heights and beat cursor in the same key.
const plates=new Map()
let activePlate=null, loadingPlate=null
// Compressed engravings retain scoped Verovio stroke rules but omit the root ID.
function restoreStaff(svg){
 const id=svg.match(/<style[^>]*>\s*#([a-zA-Z0-9_-]+)\s/)?.[1]
 return id&&!/^<svg [^>]* id=/.test(svg)?svg.replace('<svg ','<svg id="'+id+'" '):svg
}
function pianoSetup(){
 const link=$('xml'),s=song,n=shift
 link.hidden=true;link.removeAttribute('href')
 activePlate=null
 if(role!=='piano'){loadingPlate=null;return}
 link.download=s.title+'-钢琴练习谱'+(n?'-'+keyAt(s,n)+'调':'')+'.musicxml'
 if(!n&&typeof roomKey==='undefined'){
  loadingPlate=null
  link.href='piano/'+s.id+'.musicxml';link.hidden=false
  activePlate={size:s.size,cursor:s.cursor};return
 }
 const name=s.id+(n?'-key'+n:'-sheet')
 if(plates.has(name)){
  loadingPlate=null
  const v=plates.get(name)
  plates.delete(name);plates.set(name,v)
  activePlate=v;link.href=v.download;link.hidden=false;return
 }
 if(loadingPlate===name)return
 loadingPlate=name
 const load=typeof roomKey==='undefined'?
  fetch('piano/'+name+'.json').then(r=>{if(!r.ok)throw Error('score');return r.json()}):unpack(name)
 load.then(data=>{
  if(loadingPlate!==name||song!==s||shift!==n||role!=='piano')return
  if(data.svg.length!==s.bars.length||n&&(data.n!==n||data.key!==keyAt(s,n)))throw Error('key')
  const blob=(bytes,type)=>URL.createObjectURL(new Blob([bytes],{type}))
  const v={pages:data.svg.map(x=>blob(restoreStaff(x),'image/svg+xml')),download:blob(data.xml,'application/vnd.recordare.musicxml+xml'),size:data.size||s.size,cursor:data.cursor||s.cursor}
  plates.set(name,v)
  if(plates.size>4){
   const [id,old]=plates.entries().next().value
   plates.delete(id)
   for(const url of [...old.pages,old.download])URL.revokeObjectURL(url)
  }
  score()
 }).catch(()=>{
  if(loadingPlate===name&&song===s&&shift===n&&role==='piano'){
   const retry=$('retrySheet')
   if(retry)retry.textContent='钢琴谱未载入，点此重试'
  }
 }).finally(()=>{if(loadingPlate===name)loadingPlate=null})
}
function pianoBar(j){
 if(!activePlate)return '<span class="sheetPending">'+keyName()+' 调 · 排谱中</span><i class="cursor" hidden></i>'
 const src=activePlate.pages?.[j]||'piano/'+song.id+'-'+(j+1)+'.svg'
 return '<img loading="lazy" width="464" height="'+activePlate.size[j]+'" class="grand" src="'+src+'" alt="'+keyName()+' 调双手钢琴谱"><i class="cursor"></i>'
}

// Fit complete measures into the available score pane, including during row changes.
let pianoWide=get('pianoWide',false)===true
const overview=()=>role==='piano'&&!pianoWide
function setPianoView(){
 const piano=role==='piano',dense=overview(),btn=$('pianoView')
 document.body.classList.toggle('readingPiano',dense)
 btn.hidden=!piano
 btn.textContent=dense?'放大':'20+ 小节'
 btn.title=dense?'查看大谱':'切换到至少 20 小节的总览'
 btn.setAttribute('aria-label',btn.title)
 $('heading').hidden=piano
 $('readingPair').hidden=!dense
 if(!dense)$('readingPair').replaceChildren()
}
$('pianoView').onclick=()=>{
 if(role!=='piano')return
 const anchor=!follow&&items.find(b=>b.getBoundingClientRect().bottom>scrollBox.getBoundingClientRect().top+1)
 pianoWide=!pianoWide
 put('pianoWide',pianoWide)
 score()
 if(anchor){
  const row=items[+anchor.dataset.i]
  if(row)scrollBox.scrollTop+=row.getBoundingClientRect().top-scrollBox.getBoundingClientRect().top
 }
}
function gridSize(){
 if(!overview())return
 const width=scrollBox.clientWidth,height=scrollBox.clientHeight
 if(!width||!height)return
 // Reserve one row for the two partial rows during a scroll or a short final row.
 let best=-1,columns=4,rows=6
 for(const c of [3,4,5,7,10]){
  const r=Math.ceil(20/c)+1
  const w=width/c,h=(height-2)/r
  const usable=Math.min(w-8,(h-Math.min(37,Math.max(22,h*.38)))*3.15)
  if(usable>best){best=usable;columns=c;rows=r}
 }
 const sheet=$('sheet'),pitch=Math.floor((height-2)*10/rows)/10
 sheet.style.setProperty('--across',columns)
 sheet.style.setProperty('--rh',pitch+'px')
 sheet.style.setProperty('--cap-size',Math.min(14,Math.max(9,Math.floor(pitch*.162)),Math.max(9,Math.floor(width/columns*.103)))+'px')
 sheet.classList.toggle('tight',pitch<57)
 sheet.classList.toggle('tiny',pitch<43)
 sheet.dataset.columns=columns
 sheet.dataset.rows=rows
}
if(window.ResizeObserver)new ResizeObserver(()=>{
 if(overview()&&song){gridSize();locate(true)}
}).observe(scrollBox)
function smallCaption(i){
 const tokens=lay[i]
 return '<div class="snip">'+tokens.map(([at,word,end],j)=>{
  const space=j&&/[a-zA-Z0-9]$/.test(tokens[j-1][1])&&/^[a-zA-Z0-9]/.test(word)
  return (space?' ':'')+'<span data-at="'+at+'" data-end="'+end+'">'+esc(word)+'</span>'
 }).join('')+'</div>'
}
function shortMeasure(i,tag=''){
 const ch=song.bars[i][1].map(sounding)
 const name=pretty(ch.join(' · '))
 const number=String(i+1).padStart(2,'0')
 return '<div class="miniHeading"><span>'+tag+number+'</span><b>'+name+'</b></div>'+
 '<div class="notation" style="--ratio:'+464/(activePlate?.size[i]||150)+'">'+pianoBar(i)+'</div>'+smallCaption(i)
}
function pianoOverview(){
 markers=song.bars
 const notice=activePlate?'':'<button id="retrySheet">正在载入 '+keyName()+' 调钢琴谱…</button>'
 return notice+markers.map(([t,ch],i)=>'<button class="bar" data-i="'+i+'" aria-label="第 '+(i+1)+' 小节 '+ch.map(sounding).join(' ')+'">'+shortMeasure(i)+'</button>').join('')
}
function displayPair(i){
 if(!overview())return
 const pair=$('readingPair')
 const caption=items[i].querySelector('.snip')
 caption.current=null;caption.scrollLeft=0
 const next=i+1
 pair.innerHTML='<div class="closeBar active">'+shortMeasure(i,'当前 · ')+'</div>'+
  (next<song.bars.length?'<div class="closeBar">'+shortMeasure(next,'下一节 · ')+'</div>':'')
}
function trackPiano(t,x){
 if(!overview())return
 const bar=$('readingPair').firstElementChild
 if(!bar)return
 bar.querySelector('.cursor').style.left=x
 for(const row of [items[active],bar]){
  const caption=row.querySelector('.snip')
  let token
  for(const node of caption.children){
   const hit=+node.dataset.at<=t&&t<+node.dataset.end
   if(hit)token=node
   node.classList.toggle('word',hit)
  }
  if(token&&caption.current!==token){
   caption.current=token
   if(caption.scrollWidth>caption.clientWidth)caption.scrollLeft=token.offsetLeft-(caption.clientWidth-token.offsetWidth)/2
  }
 }
}
