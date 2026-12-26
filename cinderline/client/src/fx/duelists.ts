import { glazing } from "./barriers.js";
import { type Art, type Catalogue, point } from "./crew-art.js";
import { Finish } from "./surfaces.js";
import { brass, copper, half, iron, ivory, tau } from "./workshop.js";

function glassWave(c:Art) {
  const {w,S,t,e:{r},A,G}=c;
  for(let i=0;i<7;i++){
    const a=i*tau/7+t*.41;
    w.push(0,0,0,0,0,a);
    const y=Math.sin(i*38.2)*.24*r;
    w.line(S,A,.032,0,0,0,r*.46,y,0);
    w.line(S,G,.026,r*.46,y,0,r*.94,0,0);
    w.line(S,A,.018,r*.46,y,0,r*.58,y-.21*r,.2);
    w.chip(G,r*.84,.08,0,.17,.026,.07,t*5,0,y);
    w.pop();
  }
}
function fire(c:Art){
  const {w,t,p,kind,A,G,e:{r}}=c;
  if(kind==="zone"){
    // The dark crust sits just above the incandescent fracture.
    for(let i=0;i<58;i++){
      const a=i*2.39996,d=Math.sqrt((i+.4)/58)*r*.93,x=d*Math.cos(a),z=d*Math.sin(a);
      const s=.09+.09*(1+Math.sin(i*17)),heat=.5+.5*Math.sin(t*4+i*5);
      const y=c.elevation(x,z);
      w.chip(A,x,y+.042,z,s,.063,s*.84,.1,a,0,1.2+heat*2);
      w.chip("#382528",x,y+.078,z,s*.91,.067,s*.79,.12,a,.08);
      if(i%5===0) {
        c.halo(x,y+.12,z,.32+heat*.21,A,.42);
        w.chip(G,x+.04,y+.105,z,.042,.012+heat*.037,.083,.2,a,.3,2);
      }
    }
    for(let i=c.some(48);i>0;i--){
      const a=Math.random()*tau,d=Math.random()*r;
      const {x,z}=w.point(point,d*Math.cos(a),0,d*Math.sin(a));
      const y=p.y+c.elevation(d*Math.cos(a),d*Math.sin(a));
      c.M.add("spark",i%2?A:G,x,y+.095,z,.32,1+Math.random()*1.8,.14,.61,.028,1.8);
      c.M.add("dust",A,x,y+.13,z,.15,.68,0,.39,.21);
    }
    return;
  }
  if(kind==="beacon"){
    w.drum(iron,0,.09,0,.25,.16);
    w.hoop(copper,0,.19,0,.24);
    for(let i=0;i<8;i++){
      const a=i*tau/8;
      w.rod(brass,.019,.24*Math.sin(a),.19,.24*Math.cos(a),.18*Math.sin(a),.47,.18*Math.cos(a));
      w.chip(i%2?A:G,Math.sin(a)*.08,.24,.08*Math.cos(a),.074,.13+.085*Math.sin(t*6+i),.072,0,a,.24,2);
    }
    w.hoop(c.edge,0,.47,0,.18,half,0,0,c.lit);
    c.halo(0,.4,0,.63,A); c.sparks(0,.4,0,18,1.7);
  }else{
    w.chip(G,0,0,0,.116,.106,.131,t,t,0,2);
    for(let i=0;i<7;i++){
      const a=i*tau/7;
      w.chip("#502c26",.098*Math.sin(a),.066*Math.cos(a),.067*Math.sin(a*2),.066,.068,.078,a,a,a);
    }
    c.sparks(0,0,0,25,1.4);
  }
}
function flare(c:Art){
  const {w}=c;
  w.drum(copper,0,0,0,.14,.045);
  w.egg(c.G,0,.04,0,.115,.06,.115,0,0,0,3);
  w.rod(iron,.027,0,0,.09,0,0,.30);
  w.hoop(c.A,0,.022,0,.139);
  c.sparks(0,.05,0,32,2.2);
}
function charges(c:Art,n:number){
  const {w,t,phase,A,G}=c;
  const r=n>1 ? .064:0;
  for(let i=0;i<n;i++){
    const a=tau*i/n,x=r*Math.cos(a),z=r*Math.sin(a);
    w.drum(i%2?"#cd4625":"#9e3023",x,0,z,.041,.32);
    w.drum(ivory,x,.162,z,.033,.008);
  }
  for(let i=-1;i<=1;i+=2){
    w.drum(iron,0,i*.086,0,r+.044,.052);
    w.drum(A,0,i*.079,0,r+.046,.019);
  }
  w.box(c.edge,0,0,-r-.043,.063,.088,.021,0,0,0,c.lit);
  let x=0,y=.16;
  for(let i=1;i<=6;i++){
    const f=i/6*(1-phase*.93),X=.127*f*f,Y=.16+.18*f-.094*f*f*f;
    w.rod(i<3?brass:iron,.009,x,y,0,X,Y,0);x=X;y=Y;
  }
  c.halo(x,y,0,.15+.048*Math.cos(t*43),G,.94);
  c.sparks(x,y,0,38,1.85);
}
export function wheels(c:Art,y:number,z:number,r:number){
  const {w}=c;
  for(let s=-1;s<=1;s+=2){
    w.push(s*.226,y,z,-c.travel/r);
    w.drum(iron,0,0,0,r,.072,0,half);
    w.drum(brass,0,0,0,r*.71,.077,0,half);
    w.drum(c.P,0,0,0,r*.54,.08,0,half);
    w.box(c.A,0,0,0,.085,r*1.16,.024);
    w.pop();
  }
}
function cart(c:Art){
  const {w}=c;
  wheels(c,.13,-.22,.13); wheels(c,.13,.22,.13);
  w.box(iron,0,.21,0,.4,.13,.61);
  w.box(c.P,0,.34,0,.42,.18,.58);
  w.box(c.A,0,.435,0,.46,.042,.63);
  for(let s=-1;s<=1;s+=2){
    w.push(0,.52,s*.12,0,0,half+s*.15);
    charges(c,6); w.pop();
    w.drum(c.eye,s*.12,.32,-.3,.049,.056,half,0,c.lit);
  }
}
function seal(c:Art){
  const {w,P,A,G,t,kind}=c;
  const coin=kind==="wisp",r=coin ? .086:.173;
  w.push(0,kind==="pulser" ? .19+.06*Math.sin(t*5):0,0,.17,t*3);
  w.drum(coin?brass:A,0,0,0,r,.065,half);
  w.hoop(brass,0,0,0,r,0);
  for(let i=-1;i<=1;i+=2){
    w.hoop(G,0,0,i*.036,r*.72,0);
    w.box(P,0,0,i*.037,r*.63,r*.63,.013,0,0,.78);
    w.egg(c.eye,0,0,i*.049,r*.18);
    if(!coin)w.box(A,i*.062,-.18,0,.077,.19,.018,0,0,i*.32);
  }
  w.pop();
}
function lamp(c:Art){
  const {w,t,kind,A,P,G}=c;
  const mark=kind==="beacon";
  if(mark){
    w.drum(iron,0,.047,0,.24,.09);
    w.tip(P,0,.35,0,.19,.84);
    w.hoop(A,0,.27,0,.14);
  }
  w.push(0,mark ? .66:0,0,0,t*3,0,mark?1.32:1);
  w.drum(G,0,0,0,.095,.19,0,0,2);
  for(let i=0;i<4;i++){
    const a=i*half;
    w.drum(brass,Math.sin(a)*.105,0,Math.cos(a)*.105,.011,.21);
  }
  w.drum(c.edge,0,-.105,0,.123,.03);
  w.tip(iron,0,.145,0,.15,.113);
  w.egg(brass,0,.21,0,.029);
  c.halo(0,0,0,.41,G);
  if(mark)w.line(c.S,G,.09,0,0,0,0,.045,-1.35,.37);
  w.pop();
}
function sweep(c:Art){
  const r=c.e.r;
  for(let s=-1;s<=1;s+=2){
    c.w.push(0,0,0,0,0,s*c.t*2);
    c.arc(0,0,0,r*.96,0,2.6,c.G,.094);
    c.w.line(c.S,c.A,.067,-r,0,0,r,0,0,.57);
    c.w.pop();
  }
}
function popper(c:Art){
  const {w,P,A,G}=c;
  w.drum(P,0,0,0,.094,.27);
  for(let i=-2;i<=2;i++)w.drum(i%2?A:G,0,i*.056,0,.097,.023);
  w.tip(A,0,.183,0,.124,.14);
  w.egg(G,0,.26,0,.033);
  w.hoop(brass,0,-.165,0,.048,0);
}
export function door(c:Art,stage:boolean){
  const {w,P,A,t}=c;
  w.box(P,0,.035,0,.76,.07,.28);
  for(let s=-1;s<=1;s+=2){
    w.box(A,s*.31,.51,0,.055,.99,.087);
    w.box(c.edge,s*.31,.97,0,.099,.093,.112,0,0,0,c.lit);
    if(stage){
      for(let j=0;j<3;j++)w.egg(j%2?P:A,s*(.24-j*.041),.77,0,.043,.25,.051,0,0,s*(-.31-j*.11));
      w.drum(brass,s*.263,.55,0,.065,.041);
    }else w.box(iron,s*.245,.48,0,.035,.91,.073);
  }
  w.box(P,0,1,0,.71,.072,.12);
  w.egg(brass,.19,.45,0,.043);
  const y=.12+(.79*(t*.63%1));
  w.line(c.S,c.G,.036,-.23,y,0,.23,y,0,.56);
}
export const duelists: Catalogue={
  "Shopfront":{accent:"glass",wall:Finish.Glass,draw:glazing},
  Hairline:{accent:"glass",draw:glassWave},
  "Safety Glass":{accent:"glass",figure:4}, Showroom:{accent:"glass",figure:8},
  "Ash Curtain":{accent:"fire"}, "Coal Bed":{accent:"fire",draw:fire,zone:Finish.Coal},
  "Flare Pan":{accent:"fire",draw:flare,figure:9}, "Banked Fire":{accent:"fire",draw:fire,zone:Finish.Coal},
  "Runaway Cart":{accent:"blast",draw:cart}, "Short Fuse":{accent:"blast",draw:c=>charges(c,3)},
  Rubble:{accent:"blast",draw:c=>{charges(c,4);c.w.hoop(c.A,0,0,0,.12);}},
  "Demolition Notice":{accent:"blast",draw:c=>{c.w.push(0,0,0,half,0,0,1.65);charges(c,7);c.w.pop();},figure:12},
  "Final Notice":{accent:"seal",draw:seal}, Collect:{accent:"seal",draw:seal},
  "Write-Off":{accent:"seal",figure:3}, Foreclosure:{accent:"seal",figure:10},
  Glare:{accent:"sun",draw:lamp}, Quickstep:{accent:"sun",figure:3},
  "Lamp Mark":{accent:"sun",draw:lamp,figure:6}, "Sweep of the Lamp":{accent:"sun",draw:sweep},
  "Stand-In":{accent:"confetti",figure:6}, Popper:{accent:"confetti",draw:popper,figure:9},
  "Stage Door":{accent:"confetti",draw:c=>door(c,true),figure:4}, Backstage:{accent:"confetti",figure:12},
};
