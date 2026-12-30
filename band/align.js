const beatsIn=i=>song.meter?.[i]??4
const secondsAt=(min,sec)=>Number(min)*60+Number(sec.replace(':','.'))
const formatTag=t=>{const cs=Math.round(Math.max(t,0)*100);return '['+time(Math.floor(cs/100))+'.'+String(cs%100).padStart(2,'0')+']'}
const tokenize=str=>str.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*\s*|[^\s]\s*/gu)||[]
const endOf=i=>song.bars[i+1]?.[0]??song.duration
const barAt=t=>idx(song.bars,t+.001)
const barLabel=t=>{
 if(song.id==='jude'&&t<song.bars[0][0])return '弱起 · 第 4 拍'
 const i=barAt(t),frac=Math.max(0,(t-song.bars[i][0])/(endOf(i)-song.bars[i][0]))
 return '第 '+(i+1)+' 小节 · '+Math.min(beatsIn(i),1+Math.floor(frac*beatsIn(i)+.06))+' 拍'
}
function readLyrics(raw){
 const data=[],plain=[]
 let offset=Number(raw.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000
 for(const row of raw.replace(/^\uFEFF/,'').replace(/\\[ \t]*(?=\r?$)/gm,'').split(/\r?\n/)){
  const ts=[...row.matchAll(/\[(\d+):(\d{1,2}(?:[.:]\d+)?)\]/g)]
  const body=row.replace(/\[[^\]]*\]/g,'').trim()
  if(!ts.length&&!body)continue
  const txt=body.replace(/<\d+:\d+(?:[.:]\d+)?>/g,'').trim()
  if(!txt)continue
  if(!ts.length){plain.push(txt);continue}
  const start=secondsAt(ts[0][1],ts[0][2])
  for(const m of ts){
   const t=secondsAt(m[1],m[2])
   const words=[...body.matchAll(/<(\d+):(\d{1,2}(?:[.:]\d+)?)>([^<]*)/g)].map(w=>[Math.max(0,secondsAt(w[1],w[2])+t-start-offset),w[3]]).filter(w=>w[1])
   const row=[Math.max(0,t-offset),txt]
   if(words.length&&words.map(w=>w[1]).join('').trim()===txt)row.push(words)
   data.push(row)
  }
 }
 if(data.length&&plain.length)throw Error('有些行缺少时间，请统一使用带时间的歌词或纯文本。')
 if(plain.length>song.cues.length)throw Error('文本超过 '+song.cues.length+' 行，请合并短句或使用 LRC。')
 if(!data.length)plain.forEach((v,i)=>data.push([song.cues[i],v]))
 const entries=data.filter(r=>r[0]<song.duration).sort((a,b)=>a[0]-b[0])
 if(!entries.length)throw Error('请输入歌词并检查时间范围。')
 return entries
}
function currentWords(){
 const mine=get('lyrics.'+song.id,null)
 if(mine&&!get('shared.'+song.id,false))return mine
 if(song.localLrc)try{return readLyrics(song.localLrc)}catch{}
 return mine||null
}
function voicedTimes(t,end,len){
 if(!len)return []
 const cells=[],pitches=song.pitch||[]
 let total=0
 for(let x=t;x<end;x+=.05){
  let i=Math.round(x/.04998)
  let weight=pitches.length?(pitches[i]?(pitches[i]!==pitches[i-1]?1.32:1):.055):1
  total+=weight;cells.push([total,x])
 }
 return Array.from({length:len},(_,i)=>i===0?t:(cells.find(c=>c[0]>total*i/len)?.[1]??t))
}
function align(words){
 const under=song.bars.map(()=>[])
 const rows=words||song.cues.map((t,j)=>[t,'第 '+(j+1)+' 句'])
 const add=(t,txt,last)=>{if(t<song.duration)under[barAt(t)].push([t,txt,last])}
 rows.forEach(([t,line,exact],j)=>{
  const next=rows[j+1]?.[0]??song.duration
  if(!words){add(t,line,Math.min(next,t+2.4));return}
  const syllables=tokenize(line)
  const cap=Math.max(1.45,Math.min(11,syllables.length*.63))
  let end=Math.max(t+.1,Math.min(next,t+cap,song.duration))
  if(song.pitch){
   const last=song.pitch.slice(Math.floor(t/.04998),Math.ceil(end/.04998)).findLastIndex(p=>p>0)
   if(last>5)end=Math.min(end,t+.04998*last+.18)
  }
  const times=exact?[]:voicedTimes(t,end,syllables.length)
  const tokens=exact||syllables.map((w,k)=>[times[k],w])
  tokens.forEach(([x,w],k)=>add(x,w,tokens[k+1]?.[0]??Math.max(end,x+.16)))
 })
 return under
}
function strip(i){
 const groups=lay[i]
 if(!groups.length){
  const instrumental=song.sections[section(song.bars[i][0])][1]
  return '<div class="caption quiet">'+(/前奏|尾奏|间奏/.test(instrumental)?instrumental:'—')+'</div>'
 }
 const t0=song.bars[i][0],length=endOf(i)-t0
 if(lines&&groups.every(g=>g[1].length<=3)){
  const beats=Array.from({length:beatsIn(i)},()=>[])
  for(const [t,txt,end] of groups){
   const b=Math.max(0,Math.min(beatsIn(i)-1,Math.floor((t-t0)/length*beatsIn(i)+.06)))
   beats[b].push('<span data-at="'+t+'" data-end="'+end+'">'+esc(txt)+'</span>')
  }
  if(beats.every(g=>g.length<=4))return '<div class="caption measured" style="grid-template-columns:repeat('+beatsIn(i)+',1fr)">'+beats.map((g,k)=>'<div>'+g.join('')+'</div>').join('')+'</div>'
 }
 let last=-1
 return '<div class="caption '+(lines?'':'cue')+'">'+groups.map(([t,txt,end])=>{
  const beat=t<t0&&song.id==='jude'?-2:Math.max(0,Math.min(beatsIn(i)-1,Math.floor((t-t0)/length*beatsIn(i)+.06)))
  let prefix=last===beat?'':'<small>'+(beat===-2?'弱起':Number(beat+1)+'拍')+'</small>'
  last=beat
  return prefix+'<span data-at="'+t+'" data-end="'+end+'">'+esc(txt)+'</span>'
 }).join('')+'</div>'
}
function guitarMarkup(i,cs,plan){
 const on=plan.auto
 const show=cs.map((c,j)=>guitarVoicing(song,plan,song.bars[i][1][j],c))
 return '<div class="grips">'+show.map((name,j)=>'<div class="grip">'+chord(name)+(on?'<small>实音 '+pretty(cs[j])+'</small>':'')+'</div>').join('')+'</div>'
}
function pulseRow(i){
 const a=song.gtr[i]
 if(!a.length)return '<div class="ringout">'+(song.id==='jude'&&i<8?'吉他休止 · 和声参考':'吉他弱 · 和声参考')+'</div>'
 return '<div class="attack">'+a.map((v,k)=>'<b data-hit="'+v+'">'+(k%2?'&amp;':1+k/2)+'</b>').join('')+'</div>'
}
function instrumentSheet(){
 const plan=role==='guitar'?currentCapo():null
 let h='',n=role==='piano'?Math.max(1,Math.min(3,Math.floor((scrollBox.clientWidth-24)/362))):cols()
 if(role==='piano'&&!activePlate)h='<button id="retrySheet">正在载入 '+keyName()+' 调钢琴谱…</button>'
 markers=song.bars
 for(let i=0;i<markers.length;i+=n){
  let end=Math.min(i+n,markers.length)
  h+='<div class="lineHead"><strong>'+song.sections[section(markers[i][0])][1]+'</strong><small>'+time(markers[i][0])+'</small></div><div class="row">'
  for(let j=i;j<end;j++){
   let [t,ch,hits]=markers[j]
   ch=ch.map(sounding)
   let body=role==='guitar'?guitarMarkup(j,ch,plan):role==='piano'?pianoBar(j):drums(hits)
   let label=role==='piano'?'<div class="kind">'+pretty(ch.join('  ·  '))+'<span>'+(song.actual[j]?'钢琴转写':'合奏改编')+'</span></div>':''
   h+='<button aria-label="第 '+(j+1)+' 小节 '+ch.join(' ')+'" class="bar" data-i="'+j+'"><span class="no">'+String(j+1).padStart(2,'0')+(beatsIn(j)===2&&role!=='piano'?' · 2/4':'')+'</span>'+label+'<div class="notation">'+body+'</div>'+(role==='guitar'?pulseRow(j):'')+'<div class="beats">'+repeatN(beatsIn(j),()=>'<i></i>')+'</div>'+strip(j)+'</button>'
  }
  h+=repeatN(n-end+i,()=>'<div class="bar"></div>')+'</div>'
 }
 return h
}
function conductor(t,i){
 const el=items[i]
 if(!el)return
 if(role==='piano'){
  const x=(activePlate?.cursor||song.cursor)[i],v=Math.max(0,Math.min(15.999,(t-song.bars[i][0])/(endOf(i)-song.bars[i][0])*16))
  const k=Math.floor(v)
  const at=(x[k]+(x[k+1]-x[k])*(v-k))+'%'
  el.querySelector('.cursor').style.left=at
  if(overview())return trackPiano(t,at)
 }
 let part=Math.floor((t-song.bars[i][0])/(endOf(i)-song.bars[i][0])*beatsIn(i)*2)
 el.querySelectorAll('.grip').forEach((g,k,all)=>g.classList.toggle('ring',all.length===1||k===(part<beatsIn(i)?0:1)))
 el.querySelectorAll('.attack b').forEach((b,k)=>b.classList.toggle('lit',k===part))
 el.querySelectorAll('[data-at]').forEach(x=>x.classList.toggle('word',+x.dataset.at<=t&&t<+x.dataset.end))
}
function toggleCapo(){
 const k='capo.'+song.id
 put(k,!get(k,true));render()
 const {auto,fret}=currentCapo()
 toast(auto?(fret?'已恢复自动夹位 · 夹第 '+fret+' 品':'已恢复自动夹位 · 当前无需夹'):'已切换到不夹模式，按实音和弦弹奏')
}
function edit(){
 const saved=currentWords()||[]
 const hasMine=!!get('lyrics.'+song.id,null),shared=song.localLrc&&(!hasMine||get('shared.'+song.id,false))
 modal('歌词 · '+song.title,'<p>导入 LRC、增强 LRC 或逐行文本。逐字时间用 &lt;分:秒.毫秒&gt; 标注。曲库已含乐队共享歌词。自行导入的版本仅保存在本机。普通 LRC 会按人声估算字位，纯文本依次对齐 '+song.cues.length+' 个进唱点。四个声部共用本机歌词。</p><input type="file" accept=".lrc,.txt" id="file"><textarea id="text" placeholder="粘贴歌词，或选择本地文件" aria-label="歌词"></textarea><p id="msg"></p><button class="primary" id="save">对齐到所有声部</button><button class="sub" id="reset">清除本机歌词</button>')
 const field=$('text'),msg=$('msg')
 if(song.localLrc){
  const status=document.createElement('p')
  status.textContent=(shared?'当前使用乐队共享歌词':'当前使用本机歌词')+' · '+saved.length+' 行'
  field.before(status)
  if(hasMine){
   const swap=document.createElement('button')
   swap.className='sub';swap.textContent=shared?'使用本机歌词':'使用乐队共享歌词'
   swap.onclick=()=>{put('shared.'+song.id,!shared);panel.close();score()}
   field.before(swap)
  }
 }
 $('reset').hidden=!hasMine
 field.value=saved.map(([t,v,ws])=>formatTag(t)+(ws?ws.map(([x,w])=>formatTag(x).replace('[','<').replace(']','>')+w).join(''):v)).join('\n')
 $('file').onchange=async e=>{let f=e.target.files[0];if(f){if(f.size>400000)return msg.textContent='请选择小于 400 KB 的歌词文件';field.value=await f.text();msg.textContent=''}}
 $('save').onclick=()=>{
  let data
  try{data=readLyrics(field.value)}catch(e){msg.textContent=e.message;return}
  if(!put('lyrics.'+song.id,data))return msg.textContent='无法保存，请检查浏览器的本地存储权限。'
  put('shared.'+song.id,false);panel.close();score();toast('已对齐 '+data.length+' 句，四个声部均可查看')
 }
 $('reset').onclick=()=>{put('lyrics.'+song.id,null);panel.close();score()}
}
let lines,lay
