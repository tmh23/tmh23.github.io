const repeatN=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const shapes={"Gbmaj7": "2x332x", "Ab": "466544", "F": "133211", "Bbm": "x13321", "Db": "x46664", "Bbm7": "x13121", "Gb": "244322", "Dsus4": "xx0233", "D": "xx0232", "A": "x02220", "G": "320003", "F#m": "244222", "Bm": "x24432", "Gm": "355333", "C": "x32010", "Em": "022000", "B": "x24442", "F#": "244322", "E": "022100", "G#m": "466444", "Fsus4": "133311", "Eb": "x68886", "Bb": "x13331", "Csus4": "x33011", "Dm": "xx0231", "Am": "x02210", "Abm7": "464444", "Db7": "x46464", "Ebm7": "x68676", "Cm": "x35543", "Fmaj7": "xx3210", "G#m7": "464444", "A/E": "002220", "Abm7/Eb": "xx1102", "Abmaj7": "4x554x", "Am7": "x02010", "Asus2/E": "002200", "Bbadd9": "x10x11", "Bbm/F": "113321", "Bbmadd9": "688668", "Bbmaj7": "x13231", "Bm7": "x24232", "Bm7/E": "024232", "Bmaj7": "x24342", "Bsus4": "x24452", "Cm7": "x35343", "D/A": "x00232", "D/E": "0x0232", "Dadd9": "x54230", "Db9sus4": "x44444", "Dm7": "xx0211", "Dmaj7": "xx0222", "Dsus2": "xx0230", "E/F#": "2x2100", "Eadd9": "024100", "Em7": "022030", "Emaj7": "021100", "F#6": "2x4342", "F#m/A": "x04222", "F#m/C#": "x44222", "F#m7": "242222", "F#sus4": "244422", "F/E": "0x3211", "F7": "131211", "Fm7": "131111", "G/D": "xx0003", "G7": "320001", "Gadd9": "320203", "Gm/Bb": "x10033", "Gm7": "353333", "Amadd9": "x02410", "Am7/D": "x55555", "C/D": "xx0010", "C/G": "332010", "Cadd9": "x32033", "Cmaj7": "x32000", "Csus2": "x30033", "Em/B": "x22000", "Em/G": "322000", "F/C": "x33211", "Fadd9": "1x3213", "Fm": "133111", "Fm/Ab": "4x3111", "Gsus2/D": "xx0233", "D6": "xx0202", "Gsus4": "330013", "C/B": "x22010", "Amaj7": "x02120", "B7": "x21202", "B9sus4": "x22222", "C#m7": "x46454", "F#m7/C#": "x44220", "D7": "xx0212", "E7": "020100", "Gmaj7": "320002", "G#m/D#": "x66444", "Bb/A": "x03331", "Gm/F": "1x0333", "C/E": "032010", "C7": "x32310", "G/F#": "2x0003", "Em/D": "xx0000", "A/C#": "x42220", "A7": "x02020"}
const pretty=s=>s.replaceAll('b','♭').replaceAll('#','♯')
function line(x,y,a,b,w=1){return '<path stroke="currentColor" stroke-width="'+w+'" d="M'+x+' '+y+'L'+a+' '+b+'"/>'}
function oval(x,y,rx,ry=rx,fill=true){return '<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" stroke="currentColor" stroke-width="1.15" fill="'+(fill?'currentColor':'none')+'"/>'}
function chord(name){
 const shape=shapes[name].split(''),cap=Math.max(...shape.map(n=>+n||0))>4?Math.min(...shape.filter(n=>+n>0)):1
 let g=repeatN(6,i=>line(14+i*10,15,14+i*10,63,.9))+repeatN(5,i=>line(14,15+12*i,64,15+12*i,!i&&cap===1?2.5:.9))
 if(cap>1)g+='<text x="1" y="25" font-size="11" fill="currentColor">'+cap+'</text>'
 shape.forEach((a,i)=>{const x=14+i*10
 g+=a==='x'?line(x-2.8,4,x+2.8,10,1.3)+line(x-2.8,10,x+2.8,4,1.3):a==='0'?oval(x,7,3,3,false):oval(x,21+(+a-cap)*12,3.6)})
 return '<div class="diagram">'+pretty(name)+'<svg viewBox="0 0 78 67" aria-hidden="true">'+g+'</svg></div>'
}
const staff=(y,w)=>repeatN(5,i=>line(3,y+i*7,w-3,y+i*7,.85))+line(w-3,y,w-3,y+28)
const glyph=(code,x,y,size=28)=>'<text x="'+x+'" y="'+y+'" style="font-size:'+size+'px">&#x'+code+';</text>'
const sv=(w,h,g)=>'<svg class="staff" viewBox="0 0 '+w+' '+h+'">'+g+'</svg>'
function drums(hits){
 let g=staff(30,220)+glyph('e069',7,44)
 if(!hits.some(Boolean))g+=glyph(hits.length===4?'e4e4':'e4e3',112,hits.length===4?44:37)
 else hits.forEach((m,i)=>{
  const x=32+i*192/hits.length
  if(!m){g+=glyph('e4e6',x-3,44);return}
  const bottom=m&1?54.5:m&2?40.5:26.5
  if(m&1)g+=glyph('e0a4',x-4,54.5)
  if(m&2)g+=glyph('e0a4',x-4,40.5)
  if(m&4)g+=glyph('e0a9',x-4,26.5)
  const pair=hits[i%2?i-1:i+1],top=pair?10:Math.min(17,bottom-18)
  g+=line(x+3.7,bottom,x+3.7,top,1.1)
  if(pair){if(i%2===0)g+=line(x+3.3,top,x+4.2+192/hits.length,top,3.4)}else g+=glyph('e240',x+3.3,top)
 })
 return sv(220,77,g)
}
