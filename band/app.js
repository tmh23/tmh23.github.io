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
 if(item){panel.close();if(item.dataset.song!==song.id)selectSong(item.dataset.song)}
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
async function pianoFor(s){
 if(s.pages||s.loading)return
 s.loading=true
 try{
  const {xml,svg}=await unpack(s.id+'-sheet')
  s.pages=svg.map(x=>objectURL(x,'image/svg+xml'))
  s.download=objectURL(xml,'application/vnd.recordare.musicxml+xml')
  if(s===song&&role==='piano'){ $('xml').href=s.download;$('xml').hidden=false;score() }
 }catch{
  if(s===song&&role==='piano')toast('钢琴谱未载入，请检查网络后重新选择键盘')
 }finally{s.loading=false}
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
 a.pause();song=songs.find(s=>s.id===id)||songs[0];put('song',song.id);loop=null;setLoop()
 resume=false
 document.title=song.title+' · 同频';$('list').innerHTML=list()
 $('meta').innerHTML='<img src="'+song.id+'.jpg" alt=""><div><h1>'+song.title+'</h1><div class="meters"><b>'+song.artist+'</b><em></em>'+icon('metronome')+Math.round(song.bpm)+' BPM<em></em>4/4<em></em>'+pretty(song.key)+' 调</div></div>'
 $('end').textContent=time(song.duration);$('seek').max=song.duration
 $('wave').innerHTML='<defs><linearGradient id="p"><stop id="p1" stop-color="#f35330"/><stop id="p2" stop-color="#c8c9c8"/></linearGradient></defs><path fill="url(#p)" d="'+song.wave.map((v,i)=>'M'+(4*i)+' '+(40-Math.max(5,v*.4))+'h2.6v'+Math.max(10,v*.8)+'h-2.6Z').join('')+'"/>'
 source(0);render()
}

function modes(){
 $('minus').textContent='去'+roles[role][3]
 for(const id of ['full','minus']){
  const on=(id==='minus')===minus;$(id).classList.toggle('active',on);$(id).setAttribute('aria-pressed',on)
  $(id).onclick=()=>{if(!on){minus=!minus;put('minus',minus);source();if(minus)explain()}}
 }
}
function explain(){if(role==='piano'&&['yellow','sky','airport'].includes(song.id))toast('钢琴声部较弱，两版听感接近')}
function render(){
 $('toast').style.display='none'
 $('roles').innerHTML=Object.entries(roles).map(([id,[name,,symbol]])=>'<button data-role="'+id+'" aria-pressed="'+(id===role)+'" class="'+(id===role?'active':'')+'">'+icon(symbol)+name+'</button>').join('')
 $('heading').textContent=roles[role][1];$('import').hidden=false
 $('capo').hidden=role!=='guitar'
 $('capo').textContent=get('capo.'+song.id,true)?'夹 '+song.capo+' 品':'原调'
 $('capo').onclick=toggleCapo
 $('xml').hidden=role!=='piano'||!song.pages
 if(role==='piano'){
  $('xml').download=song.title+'-钢琴练习谱.musicxml'
  if(song.pages)$('xml').href=song.download
  else pianoFor(song)
 }
 $('sheet').className=role
 score();setFollow(true)
}
$('roles').onclick=e=>{
 const id=e.target.closest('button')?.dataset.role
 if(!id||id===role)return
 role=id;put('role',id)
 if(minus)source();else modes()
 render();if(minus)explain()
}
function section(t){return idx(song.sections,t)}
function cols(){return scrollBox.clientWidth<610?2:scrollBox.clientWidth<775?3:4}
function score(){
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
  h=instrumentSheet()
 }
 $('sheet').innerHTML=h;items=[...$('sheet').querySelectorAll('button[data-i]')];update(true)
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
 let top=Math.max(0,y-Math.max(role==='vocals'?18:45,(scrollBox.clientHeight-el.offsetHeight)*.34))
 scrollBox.scrollTo({top,behavior:immediate||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
}
function liveBpm(){
 if(song.meter){
  const i=barAt(position()),a=Math.max(0,i-1),b=Math.min(song.bars.length-1,i+2)
  return Math.round(60*song.meter.slice(a,b).reduce((n,x)=>n+x,0)/(song.bars[b][0]-song.bars[a][0]))
 }
 return song.id==='sky'&&position()>=307.94?78:Math.round(song.bpm)}
function position(){return pending??(a.currentTime||0)}
function update(force=false){
 if(!markers.length)return
 let t=position()
 if(loop?.b!=null&&!a.paused&&t>=loop.b){a.currentTime=loop.a;t=loop.a;force=true}
 const p=Math.min(1,t/song.duration)
 $('now').textContent=time(t);$('seek').value=t;$('needle').style.left=p*100+'%'
 $('p1').setAttribute('offset',p);$('p2').setAttribute('offset',p)
 let s=section(t)
 const bpm=liveBpm(),sig=beatsIn(barAt(t))+'/4'
 const meter=$('meta').querySelector('.meters')
 if(meter.dataset.bpm!==String(bpm)+sig){
  meter.dataset.bpm=String(bpm)+sig
  meter.innerHTML='<b>'+song.artist+'</b><em></em>'+icon('metronome')+bpm+' BPM<em></em>'+sig+'<em></em>'+pretty(song.key)+' 调'
 }
 if(sect!==s){sect=s;$('section').innerHTML=song.sections[s][1]+icon('chevron-down')}
 let i=idx(markers,t+.025)
 if(i!==active||force){
  items[active]?.classList.remove('active');active=i;items[i].classList.add('active');tick=-1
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
 t=Math.max(0,Math.min(song.duration,t))
 if(loop?.b!=null&&!keep&&(t<loop.a||t>=loop.b)){loop=null;setLoop()}
 if(pending!==null)pending=t;else a.currentTime=t
 update(true)
}
$('seek').oninput=e=>{if(!follow)setFollow(true);seek(+e.target.value)}
function step(d){
 const b=song.bars,i=idx(b,position()+.03)+d
 seek(i<0?0:i>=b.length?song.duration:b[i][0]);setFollow(true)
}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1)
async function play(){
 if(a.ended)seek(loop?.a||0)
 try{await a.play()}catch(e){if(e.name!=='AbortError')toast('请再点一次播放')}
}
function toggle(){
 if(!song)return
 if(failedAudio)return source(position(),true)
 if(loadingAudio){resume=!resume;indicator();toast(resume?'载入后自动播放':'已取消自动播放');return}
 if(a.paused)play();else a.pause()}
$('play').onclick=toggle
function anim(){update();if(!a.paused&&!document.hidden)raf=requestAnimationFrame(anim)}
function changed(){
 indicator()
 cancelAnimationFrame(raf);if(!a.paused)anim()
}
a.onplay=a.onpause=changed;a.ontimeupdate=()=>update()
a.onended=()=>{if(loop?.b!=null){seek(loop.a,true);play()}else changed()}
a.onerror=()=>{if(a.hasAttribute('src')){failedAudio=true;audioCache.delete(song.id+'-'+(minus?role:'full'));indicator();toast('音频无法播放，请重试')}}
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
 modal('播放速度',[.5,.65,.75,.85,.9,1,1.1,1.25,1.5].map(r=>'<button class="menuBtn '+(r===rate?'active':'')+'" data-r="'+r+'">'+(r===1?'1.0':r)+'× <small>'+Math.round(liveBpm()*r)+' BPM</small>'+(r===rate?icon('check'):'')+'</button>').join(''))
 $('inner').querySelectorAll('button').forEach(b=>b.onclick=()=>{rate=+b.dataset.r;a.defaultPlaybackRate=a.playbackRate=rate;$('speed').textContent=(rate===1?'1.0':rate)+'×';panel.close()})
}
function setLoop(){
 $('loop').classList.toggle('active',!!loop);$('loop').querySelector('span').textContent=loop&&!loop.b?'设 B':'A–B'
 const r=$('rangeAB');r.style.display=loop?'block':'none'
 if(loop){r.style.left=loop.a/song.duration*100+'%';r.style.width=((loop.b??loop.a)-loop.a)/song.duration*100+'%'}
}
$('loop').onclick=()=>{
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
  guitar:'点「夹几品」或「原调」切换。变调夹模式上方是相对指法，下方是实际和弦。标准调弦，左至右六弦到一弦。× 不弹，○ 空弦。两和弦各占两拍。数字与 &amp; 表示八分拍位，深色为吉他起音估计。',
  piano:'上谱表右手，下谱表左手，注意两行各自的谱号。钢琴转写来自钢琴分轨，合奏改编取自人声、吉他等声部与低音。音符和时值经过量化，可能有误。点 XML 可下载双手练习谱。',
  vocals:'播放时高亮当前歌词，带逐字时间的歌词会随拍标出唱到的位置。点「歌词」导入自己的 LRC 或逐行文本。点击句子可从该句练习。'
 }
 if(song.id==='jude')hints[role]+=' 本曲人声弱起，钢琴随后进入。两段桥段各有一小节 2/4。合唱按录音分轮，可用段落菜单直接跳转。'
 modal('练习说明','<strong>'+roles[role][1]+'</strong><p>'+hints[role]+'</p><strong>跟谱与循环</strong><p>谱下歌词按拍分组，长词旁标出起拍。逐句歌词按人声估算分拍，导入逐字时间可以更准。点谱面或段落跳转，左右键切换小节。手动滑动暂停跟谱，点「跟谱」恢复。点 A–B 设置起点，再点设置终点，第三次取消。</p><strong>伴奏</strong><p>「原曲」播放完整录音，「去'+roles[role][3]+'」播放减去当前声部的伴奏。分轨可能有串音，去钢琴仍可能听见合成器。节拍、谱面与进唱时间根据本地录音整理，部分段落有误差。</p>')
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
