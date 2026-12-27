// Optional fixture generator. The pre-rendered silent clip ships with the demo.
import { createCanvas } from '@napi-rs/canvas';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';

const w = 1280, h = 720, horizon = 442, fps = 24, duration = 16;
const sky = createCanvas(w, h), frame = createCanvas(w, h);
let c = sky.getContext('2d');
let seed = 37219;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const { PI, sin, cos } = Math;
function dot(x,y,r,color) {
  c.fillStyle = color;
  c.beginPath(); c.arc(x,y,r,0,PI*2); c.fill();
}
function poly(color,...pairs) {
  c.fillStyle = color;
  c.beginPath();
  for (let i=0;i<pairs.length;i+=2) c.lineTo(pairs[i],pairs[i+1]);
  c.closePath(); c.fill();
}
function wash(x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color); g.addColorStop(1,'transparent');
  c.fillStyle=g; c.fillRect(x-r,y-r,r*2,r*2);
}
const gradient=c.createLinearGradient(0,0,0,horizon);
['#21194e','#584493','#ad5996','#f57e91','#ffb28c','#ffe2ac'].forEach((color,i)=>gradient.addColorStop(i/5,color));
c.fillStyle=gradient; c.fillRect(0,0,w,horizon);
wash(362,330,345,'#ffae70b0');
for(let i=0;i<170;i++) dot(random()*w,random()*225,random()*1.2,'#fffaffb0');
for(let i=0;i<34;i++){
  const x=random()*w,y=80+random()*295,l=40+random()*225;
  for(let j=0;j<15;j++) {
    const a=x+random()*l,b=y+random()*10;
    poly('#ffbeaa18',a,b,a+l*random(),b-6,a+12,b+random()*4);
  }
}
dot(354,310,77,'#ffedbf');
wash(354,310,135,'#fff3bc88');
dot(354,310,76,'#fff5d9');
function ridge(base,amp,phase,fill,trees) {
  let y=base;
  c.fillStyle=fill;
  for(let x=0;x<w;x++) {
    const crest=base+amp*(.6*sin(phase+x/153)+.23*cos(phase*3+x/51)+.09*sin(x/18+phase)+.05*cos(x/6));
    y+=(crest-y)*.2+(random()-.5)*4;
    c.fillRect(x,y,1.4,horizon-y);
    if(trees && random()<.28){
      const a=random()*14;
      poly(fill,x-3,y+2,x,y-a,x+3,y+2);
    }
  }
}
ridge(341,46,-1.4,'#c17591',false);
ridge(375,54,1,'#955583',false);
ridge(402,41,3.6,'#613e72',true);
ridge(431,18,1.4,'#42305b',true);
const ink='#251934';
for(let i=0;i<190;i++){
  const x=random()*w,y=434+random()*7;
  dot(x,y,random()*1.5,'#ffbb83');
  wash(x,y,8,'#ff9e5338');
}
// Distant gate, with flared feet and a shallow curved lintel.
c.save(); c.translate(930,horizon);
for(const sign of [-1,1]) {
  const x=sign*86;
  poly(ink,x-12,0,x-8*sign-8,-198,x-8*sign+8,-198,x+12,0);
  c.fillStyle=ink; c.fillRect(x-15,-27,30,27);
  c.fillStyle='#f49b7c'; c.fillRect(x-12,-60,2,29);
}
c.fillStyle=ink; c.fillRect(-123,-151,246,11); c.fillRect(-9,-190,18,48);
c.beginPath(); c.moveTo(-160,-219); c.quadraticCurveTo(0,-193,160,-219);
c.lineTo(149,-201); c.quadraticCurveTo(0,-180,-149,-201); c.fill();
c.fillRect(-130,-192,260,9);
c.strokeStyle=ink; c.lineWidth=3;
c.beginPath(); c.moveTo(-84,-129); c.quadraticCurveTo(0,-85,84,-129); c.stroke();
for(let x=-60;x<=60;x+=30){
  const y=-107-22*x*x/7056;
  poly('#fff1cc',x-3,y,x+3,y,x+2,y+8,x+6,y+8,x+2,y+18,x-3,y+11,x-1,y+11);
}
c.restore();
for(let i=0;i<35;i++) {
  const x=745+random()*360;
  dot(x,449,random()*17,ink);
}
const foreground=createCanvas(w,h);
c=foreground.getContext('2d');
function twig(x,y,dir,len,thick,level){
  const u=x+cos(dir)*len, v=y+sin(dir)*len;
  c.strokeStyle=ink; c.lineCap='round'; c.lineWidth=thick;
  c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); c.stroke();
  if(level>0) {
    for(let i=-1;i<=1;i++) twig(u,v,dir+i*(.4+.4*random())+.12*(random()-.5),len*(.48+.31*random()),thick*.63,level-1);
  } else {
    for(let j=0;j<12;j++){
      const a=u+(random()-.5)*47,b=v+(random()-.5)*36,r=1+random()*7;
      dot(a,b,r,['#63305a','#95446a','#bf537d','#e57293','#f699b3'][Math.floor(random()*5)]);
      if(j%4===0) dot(a+3,b-2,2,'#ffd1c8');
    }
  }
}
twig(-38,212,-.72,140,24,4);
twig(-66,52,-.14,190,35,4);
twig(1310,12,2.68,96,16,4);
for (let i=0;i<190;i++) {
  const x=random()<.5 ? random()*210 : w-random()*290;
  const y=h-86*(Math.abs(x-640)/640)**5*random();
  poly('#281936',x,h,x-13-random()*45,y-25*random(),x+8,h);
}
const sparkles=Array.from({length:380},()=>[354+(random()+random()-1)*255,random()*280,random()*6,random()*20]);
const petals=Array.from({length:90},()=>[random()*1600,random()*870,2+random()**3*12,random()*6]);
function titles(t){
  const vertical=t>=8;
  const words=t<4?['湖に夕暮れが降りる','暮色落在湖面']:t<8?['遠くの灯りが揺れる','远方灯火轻轻摇曳']:t<12?['風が花びらを運ぶ','风带着花瓣越过黄昏']:['明日もここで会おう','明天也在这里相见'];
  c.textAlign='center';c.textBaseline='middle'; c.lineJoin='round';
  for (const [i,text] of words.entries()){
    c.font='600 35px "Hiragino Mincho ProN","Songti SC",serif';
    const progress=(t%4)/3*text.length;
    [...text].forEach((ch,j)=>{
      const offset= j-(text.length-1)/2;
      const x=vertical?(i?50:1230):640+offset*43;
      const y=vertical?360+offset*48:i?666:54;
      const k=Math.max(0,1-Math.abs(progress-j)*1.1);
      c.save(); c.translate(x,y-4*k); c.scale(1+k*.14,1+k*.14);
      c.strokeStyle='#3b163eac'; c.lineWidth=5; c.strokeText(ch,0,0);
      c.fillStyle=progress>j?'#ffbeda':'white'; c.fillText(ch,0,0); c.restore();
    });
  }
}
c=frame.getContext('2d');
function paint(t) {
  c.drawImage(sky,0,0);
  for(let j=0;j<h-horizon;j+=2){
    const dx=(1+j*.05)*(sin(j*1.4+t*2)+.65*sin(j*4.1-t*3));
    c.drawImage(sky,32+dx,horizon-2-Math.floor(j*.86),w-64,2,0,horizon+j,w,2);
  }
  const water=c.createLinearGradient(0,horizon,0,h);
  water.addColorStop(0,'#9c507324');water.addColorStop(1,'#1c153ce0');
  c.fillStyle=water; c.fillRect(0,horizon,w,h-horizon);
  for(const [x,y,p,len] of sparkles) {
    c.fillStyle='rgba(255,231,172,'+(.4+.38*sin(t*3+p))+')';
    c.fillRect(x+sin(p+t)*8,y+horizon,len,1+y*.005);
  }
  c.drawImage(foreground,0,0);
  for(const [x,y,r,p] of petals) {
    c.save();
    c.translate((x+60*t+19*sin(t+p))%1600-115,(y+23*t+r*1.3*t+19*sin(2*t+p))%870-70);
    c.rotate(p+sin(t+p)+t*.6);
    c.scale(r,r*(.17+.42*Math.abs(sin(2*t+p))));
    c.fillStyle=r>8?'#ffb8d2e6':'#fff2e3d9';
    c.beginPath();c.moveTo(-1,0);c.bezierCurveTo(-.3,-1.3,1,-1.2,.87,-.25);
    c.lineTo(.6,0);c.lineTo(.91,.23);c.bezierCurveTo(1,.88,-.2,1.4,-1,0);c.fill();
    c.restore();
  }
  titles(t);
}
paint(1.25);
writeFileSync('public/poster.jpg',frame.toBuffer('image/jpeg',92));
if(!process.argv.includes('--poster')){
  const encoder=spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','1280x720','-r',String(fps),'-i','-','-an','-c:v','libx264','-threads','4','-preset','fast','-crf','18','-g','24','-pix_fmt','yuv420p','-movflags','+faststart','public/sample.mp4'],{stdio:['pipe','ignore','inherit']});
  const done=once(encoder,'exit');
  for(let i=0;i<duration*fps;i++){
    paint(i/fps);
    if(!encoder.stdin.write(frame.data())) await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();
  if((await done)[0]!==0) throw Error('ffmpeg encoding failed');
}
