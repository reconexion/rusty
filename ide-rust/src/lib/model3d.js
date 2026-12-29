// Visor 3D de bloques (provisional). En la app real se cargan los .glb con three.js o wgpu.
export const ANIMS = { heroe: ["quieto","caminar","correr","saltar","disparar"], auto: ["quieto","rodar","saltar"] };

// view: { t: tiempo, a: ángulo, act: animación }
export function paintModel(g, car, view) {
  const { t, a, act } = view;
  const boxes=car?[[0,0,0,3,.7,1.5,"#c0504d"],[-.2,.65,0,1.6,.6,1.4,"#8fb8de"],...[[-1,.75],[1,.75],[-1,-.75],[1,-.75]].map(([x,z])=>[x,-.45,z,.6,.6,.25,"#222222","wheel"]),...[[-1,.89],[1,.89],[-1,-.89],[1,-.89]].map(([x,z])=>[x,-.45,z,.4,.1,.04,"#b9bec5","wheel"])]
   :[[0,1.25,0,.7,.7,.7,"#c99470"],[0,.35,0,.9,1,.5,"#6d7280"],[-.62,.35,0,.3,1,.3,"#6d7280","armL"],[.62,.35,0,.3,1,.3,"#6d7280","armR"],[-.23,-.7,0,.38,1.1,.4,"#2f4263","legL"],[.23,-.7,0,.38,1.1,.4,"#2f4263","legR"]];
  const faces=[[0,1,3,2,.8],[4,6,7,5,.65],[0,4,5,1,.5],[2,3,7,6,1.15],[0,2,6,4,.7],[1,5,7,3,.9]];
    {
    g.clearRect(0,0,600,420);const polys=[];
    const speed=act==="correr"?11:act==="caminar"?5:0,amp=act==="correr"?1:act==="caminar"?.55:0;
    const sw=Math.sin(t*speed)*amp,jump=act==="saltar"?Math.abs(Math.sin(t*4))*.6:act==="quieto"?Math.sin(t*2)*.03:0;
    for(const [x,y,z,sx,sy,sz,col,part] of boxes){
      const pts=[];
      for(let i=0;i<8;i++){
        let px=x+(i&4?sx:-sx)/2,py=y+(i&2?sy:-sy)/2,pz=z+(i&1?sz:-sz)/2;
        if(part==="wheel"&&act==="rodar"){const r=-t*9,dx=px-x,dy=py-y;px=x+dx*Math.cos(r)-dy*Math.sin(r);py=y+dx*Math.sin(r)+dy*Math.cos(r)}
        else if(part&&part!=="wheel"){
          let r=part==="armL"||part==="legR"?sw:-sw;
          if(act==="disparar"&&part==="armR")r=-1.57+Math.max(0,Math.sin(t*14))*.18;
          const top=part.startsWith("arm")?.8:-.15,dy=py-top;
          py=top+dy*Math.cos(r)-pz*Math.sin(r);pz=dy*Math.sin(r)+pz*Math.cos(r);
        }
        py+=jump+(car&&act==="rodar"&&part!=="wheel"?Math.sin(t*18)*.025:0);
        const X=px*Math.cos(a)-pz*Math.sin(a),Z=px*Math.sin(a)+pz*Math.cos(a);
        const Y=py*Math.cos(.45)-Z*Math.sin(.45),D=py*Math.sin(.45)+Z*Math.cos(.45);
        pts.push([300+X*125,230-Y*125,D]);
      }
      for(const [i,j,k,l,sh] of faces){const q=[pts[i],pts[j],pts[k],pts[l]];polys.push({q,col,sh,d:q.reduce((s,p)=>s+p[2],0)/4})}
    }
    polys.sort((p,q)=>p.d-q.d);
    for(const p of polys){
      const n=parseInt(p.col.slice(1),16);
      g.fillStyle=`rgb(${[16,8,0].map(s=>Math.min(255,((n>>s)&255)*p.sh)).join()})`;
      g.beginPath();p.q.forEach((v,i)=>i?g.lineTo(v[0],v[1]):g.moveTo(v[0],v[1]));g.closePath();g.fill();
    }
  }
}
