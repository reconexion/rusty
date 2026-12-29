// Pecera del tema Frutiger Aero. Los peces se dibujan por código; también acepta PNG propios.
export function createAquarium(c, isStill) {
const g=c.getContext("2d");
let W=0,H=0,t=0,last=0,mine=[];
const R=(a,b)=>a+Math.random()*(b-a);
// especie: [lomo, costado, vientre, aleta, largo, alto, franjas]
const SP={
 dorado:["#c2410c","#ff8a1f","#ffd9a0","#ff9d3c",92,44,null],
 payaso:["#b83a08","#f97316","#ffb066","#f57c1f",74,36,"payaso"],
 cirujano:["#0b2a8a","#1d63e0","#63a8ff","#ffd21f",88,48,"cirujano"],
 neon:["#1b5e6b","#8fd7e0","#e8fbff","#cfeef2",44,13,"neon"],
 angel:["#9a9fa8","#e8e9ee","#ffffff","#d8dae0",62,62,"angel"]};
const fish=["dorado","dorado","payaso","payaso","cirujano","neon","neon","neon","neon","angel"].map(k=>({k,x:R(0,1),y:R(.12,.8),v:R(25,55)*(k==="neon"?1.3:1),d:Math.random()<.5?-1:1,s:R(.8,1.25),f:R(0,6)}));
const bubbles=Array.from({length:45},()=>({x:R(0,1),y:R(0,1),r:R(1.5,7),v:R(20,60)}));
const weeds=Array.from({length:26},(_,i)=>({x:(i+R(-.3,.3))/25,h:R(60,210),w:R(5,12),f:R(0,6),col:["#1f8a4c","#3aa655","#6cbf3f","#14724a"][i%4]}));
const stones=Array.from({length:240},()=>({x:R(0,1),y:R(0,1),r:R(2,8),col:["#e8d6a8","#cdb67f","#f3e7c4","#a9946a","#8f8a7a"][Math.random()*5|0]}));
function size(){const d=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;c.width=W*d;c.height=H*d;g.setTransform(d,0,0,d,0,0)}
function fin(col,pts){g.beginPath();g.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=4)g.quadraticCurveTo(pts[i],pts[i+1],pts[i+2],pts[i+3]);g.closePath();g.globalAlpha=.78;g.fillStyle=col;g.fill();g.globalAlpha=.35;g.strokeStyle="#fff";g.lineWidth=.8;
  for(let i=4;i<pts.length;i+=4){g.beginPath();g.moveTo(pts[0],pts[1]);g.lineTo(pts[i],pts[i+1]);g.stroke()}g.globalAlpha=1}
function drawFish(f){
  const [top,mid,low,fc,L,Hh,mark]=SP[f.k],l=L/2,h=Hh/2,w=Math.sin(t*7+f.f)*h*.3;
  // cola y aletas
  fin(fc,[-l*.7,0, -l*1.05,-h*.3,-l*1.55,-h*.95+w, -l*1.25,w*.6,-l*1.55,h*.95+w, -l*1.05,h*.3,-l*.7,0]);
  const big=mark==="angel"?1.9:1;
  fin(fc,[-l*.4,-h*.75, -l*.3,-h*1.55*big,l*.05+w*.3,-h*1.35*big, l*.2,-h*1.05,l*.35,-h*.7]);
  fin(fc,[-l*.35,h*.75, -l*.3,h*1.4*big,-l*.05+w*.3,h*1.25*big, l*.1,h,l*.2,h*.75]);
  const body=()=>{g.beginPath();g.moveTo(l,h*.08);g.bezierCurveTo(l*.75,-h*.85,l*.1,-h*1.15,-l*.45,-h*.6);g.quadraticCurveTo(-l*.7,-h*.25,-l*.8,-h*.18);g.lineTo(-l*.8,h*.18);g.quadraticCurveTo(-l*.7,h*.25,-l*.45,h*.6);g.bezierCurveTo(l*.1,h*1.15,l*.75,h*.75,l,h*.08);g.closePath()};
  const gr=g.createLinearGradient(0,-h,0,h);gr.addColorStop(0,top);gr.addColorStop(.45,mid);gr.addColorStop(1,low);
  body();g.fillStyle=gr;g.fill();g.save();body();g.clip();
  if(mark==="payaso")for(const x of[.42,-.08,-.6]){g.strokeStyle="#111";g.lineWidth=l*.24;g.beginPath();g.moveTo(l*x,-h);g.quadraticCurveTo(l*(x+.12),0,l*x,h);g.stroke();g.strokeStyle="#fff";g.lineWidth=l*.16;g.stroke()}
  if(mark==="cirujano"){g.fillStyle="#06143f";g.beginPath();g.ellipse(-l*.1,-h*.25,l*.55,h*.38,-.15,0,7);g.fill();g.fillStyle=mid;g.beginPath();g.ellipse(-l*.02,-h*.18,l*.25,h*.17,0,0,7);g.fill()}
  if(mark==="neon"){g.strokeStyle="#21e6ff";g.lineWidth=h*.45;g.beginPath();g.moveTo(l*.7,-h*.15);g.lineTo(-l*.8,-h*.05);g.stroke();g.fillStyle="#ef2b3a";g.fillRect(-l*.8,h*.15,l*.85,h)}
  if(mark==="angel"){g.strokeStyle="#22252c";g.lineWidth=l*.13;for(const x of[.55,.05,-.5]){g.beginPath();g.moveTo(l*x,-h*1.2);g.quadraticCurveTo(l*(x+.08),0,l*x,h*1.2);g.stroke()}}
  if(mark!=="neon"){g.strokeStyle="#ffffff30";g.lineWidth=.8;for(let x=-l*.7;x<l*.4;x+=6)for(let y=-h;y<h;y+=6){g.beginPath();g.arc(x+((y/6)&1?3:0),y,3.4,-1.2,1.2);g.stroke()}}
  const sh=g.createLinearGradient(0,-h,0,0);sh.addColorStop(0,"#ffffff00");sh.addColorStop(.4,"#ffffff66");sh.addColorStop(1,"#ffffff00");g.fillStyle=sh;g.fillRect(-l,-h*.9,l*2,h*.8);g.restore();
  // branquia, aleta lateral, boca y ojo
  g.strokeStyle="#0003";g.lineWidth=1.2;g.beginPath();g.arc(l*.72,0,h*.62,2,4.3);g.stroke();
  fin(fc,[l*.2,h*.12, -l*.05,h*.05+w*.5,-l*.2,h*.55+w*.5, l*.02,h*.6,l*.2,h*.12]);
  g.beginPath();g.moveTo(l*.98,h*.12);g.lineTo(l*.82,h*.2);g.stroke();
  const e=Math.max(2.4,Math.min(l,h)*.17);
  for(const [r,col,dx] of[[e,"#f6f3e8",0],[e*.66,"#0a0c10",e*.12],[e*.22,"#fff",e*.35]]){g.beginPath();g.arc(l*.66+dx,-h*.14-(col==="#fff"?e*.3:0),r,0,7);g.fillStyle=col;g.fill()}
}
function paint(dt){
  t+=dt;
  const bg=g.createLinearGradient(0,0,0,H);const dk=document.documentElement.classList.contains("aeroneg");(dk?["#1c3444","#08131c","#02060a","#000"]:["#c8f6ff","#4fc3ea","#0f7fbd","#06466f"]).forEach((col,i)=>bg.addColorStop([0,.25,.7,1][i],col));g.fillStyle=bg;g.fillRect(0,0,W,H);
  g.save();g.globalCompositeOperation="lighter";
  for(let i=0;i<7;i++){const x=W*(i+.3)/7+Math.sin(t*.35+i*2)*60,r=g.createLinearGradient(0,0,0,H*.85);r.addColorStop(0,dk?"#38c8ff1c":"#ffffff38");r.addColorStop(1,"#ffffff00");g.fillStyle=r;g.beginPath();g.moveTo(x,0);g.lineTo(x+50+i%3*25,0);g.lineTo(x+200,H*.85);g.lineTo(x+60,H*.85);g.fill()}
  g.restore();
  // superficie
  g.fillStyle=dk?"#7fd8ff30":"#ffffff70";g.beginPath();g.moveTo(0,0);for(let x=0;x<=W+20;x+=20)g.lineTo(x,9+Math.sin(x*.03+t*2)*4+Math.sin(x*.011-t)*3);g.lineTo(W,0);g.fill();
  for(const w of weeds){const x=w.x*W,sway=Math.sin(t*1.1+w.f)*16;g.strokeStyle=w.col;g.lineCap="round";g.lineWidth=w.w;g.beginPath();g.moveTo(x,H);g.bezierCurveTo(x-sway,H-w.h*.35,x+sway*1.4,H-w.h*.7,x+sway,H-w.h);g.stroke();
    g.lineWidth=w.w*.55;for(let k=1;k<4;k++){const y=H-w.h*k/4;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+(k%2?18:-18),y-8,x+(k%2?26:-26)+sway*.5,y-26);g.stroke()}}
  const sand=g.createLinearGradient(0,H-55,0,H);sand.addColorStop(0,"#efe0b4");sand.addColorStop(1,"#a98f5d");g.fillStyle=sand;g.beginPath();g.moveTo(0,H);for(let x=0;x<=W+40;x+=40)g.lineTo(x,H-34-Math.sin(x*.013)*14);g.lineTo(W,H);g.fill();
  for(const s of stones){g.fillStyle=s.col;g.beginPath();g.ellipse(s.x*W,H-30+s.y*30,s.r,s.r*.65,0,0,7);g.fill()}
  const list=mine.length?[...fish,...mine]:fish;
  for(const f of list){
    f.x+=f.d*f.v*dt/W;if(f.x>1.1){f.d=-1}if(f.x<-.1){f.d=1}
    g.save();g.translate(f.x*W,f.y*H+Math.sin(t*1.3+f.f)*14);g.scale(f.d*f.s,f.s);g.rotate(Math.sin(t*1.3+f.f+1.5)*.06);
    if(f.img){const k=110/f.img.width;g.drawImage(f.img,-55,-f.img.height*k/2,110,f.img.height*k)}else drawFish(f);
    g.restore();
  }
  for(const b of bubbles){b.y-=b.v*dt/H;if(b.y<0){b.y=1;b.x=R(0,1)}const x=b.x*W+Math.sin(t*2+b.r)*6,y=b.y*H;
    g.strokeStyle="#ffffffb0";g.lineWidth=1;g.beginPath();g.arc(x,y,b.r,0,7);g.stroke();g.fillStyle="#ffffffd0";g.beginPath();g.arc(x-b.r*.35,y-b.r*.35,b.r*.22,0,7);g.fill()}
  if(dk){g.fillStyle="#00000030";g.fillRect(0,H-260,W,260)}
  // reflejos del vidrio de la pecera
  const gl=g.createLinearGradient(0,0,W,H);gl.addColorStop(.1,"#fff0");gl.addColorStop(.16,"#ffffff30");gl.addColorStop(.22,"#fff0");gl.addColorStop(.78,"#fff0");gl.addColorStop(.81,"#ffffff22");gl.addColorStop(.84,"#fff0");g.fillStyle=gl;g.fillRect(0,0,W,H);
  g.strokeStyle="#e8fbffaa";g.lineWidth=10;g.strokeRect(0,0,W,H);
}
let drawn="";
let raf=0;
(function loop(now){
  const on=document.documentElement.classList.contains("aero"),dt=Math.min(.05,(now-last)/1000||0);last=now||0;
  if(on){const still=isStill()||matchMedia("(prefers-reduced-motion:reduce)").matches,key=innerWidth+"x"+innerHeight+mine.length+document.documentElement.className;
    if(W!==innerWidth||H!==innerHeight)size();
    if(!still){paint(dt);drawn=""}else if(drawn!==key){paint(0);drawn=key}}
  else drawn="";
  raf=requestAnimationFrame(loop);
})(0);

return {
  setImages(urls){ mine=[]; urls.forEach(src=>{const im=new Image();im.onload=()=>mine.push({img:im,x:R(.1,.9),y:R(.15,.75),v:R(25,50),d:Math.random()<.5?-1:1,s:R(.85,1.2),f:R(0,6)});im.src=src}) },
  stop(){ cancelAnimationFrame(raf) },
};
}
