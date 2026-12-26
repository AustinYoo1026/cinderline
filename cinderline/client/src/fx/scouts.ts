import type { Art, Catalogue } from "./crew-art.js";
import { wheels } from "./duelists.js";
import { beast, bird, swarm } from "./menagerie.js";
import { brass, copper, half, iron, ivory, tau } from "./workshop.js";

export function lance(c:Art,type:"piston"|"barb"|"hook"){
  const {w,e:{r,len,h},phase,A,G,S}=c;
  const hook=type==="hook",piston=type==="piston";
  const reach=len*Math.min(1,phase*5)*(hook?Math.min(1,(1-phase)*1.8):1);
  w.push(0,0,0,h);
  w.line(S,c.edge,.09,0,0,0,0,0,-len,.79*(1-phase));
  w.line(S,G,.027,0,0,0,0,0,-reach,1-phase);
  if(piston){
    for(let i=0;i<5;i++){
      const k=(phase+i*.2)%1;
      c.arc(0,0,-len*k,r*(.47+.53*k),k*5,tau,A,.085,1-phase,19);
    }
  }else{
    w.push(0,0,-reach,0,0,0,Math.min(1,(1-phase)*6));
    w.drum(iron,0,0,.49,.048,.98,half);
    w.drum(A,0,0,.82,.059,.134,half);
    if(hook){
      w.hoop(brass,0,.027,.22,.201,half);
      w.tip(ivory,.179,.024,.438,.064,.24,half);
    }else{
      w.tip(G,0,0,.08,.11,.36,-half);
      for(let s=-1;s<=1;s+=2)w.rod(brass,.034,0,0,.018,s*.204,0,.401);
    }
    w.pop();
    let x=0,y=0;
    for(let i=1;i<=26;i++){
      const k=i/26,a=i*1.34+phase*11,d=Math.sin(Math.PI*k)*.164;
      const X=d*Math.sin(a),Y=d*Math.cos(a)-(hook ? .36:0)*Math.sin(Math.PI*k);
      w.line(S,A,.043,x,y,-reach*(i-1)/26,X,Y,-reach*k,.79*(1-phase));x=X;y=Y;
    }
  }
  w.pop();
}

function rubble(c:Art,big=false){
  const {w,t,kind,e:{r},A,P}=c;
  if(kind==="lob"){
    w.chip(P,0,0,0,.159,.146,.114,.5,t*7);
    for(let i=0;i<3;i++)w.hoop(A,0,0,0,.162,i*.75,t+i);
    c.sparks(0,0,0,29,1.72);return;
  }
  for(let i=0;i<19;i++){
    const x=(i/9-1)*r*.91,u=(t*2+i*.37)%1,s=(big ? .25:.126)*Math.sin(u*Math.PI);
    const y=-(big?1.34:.99)+4*u*(1-u)*(big?1.25:.48);
    w.chip(i%3?P:A,x,y,u*.41,s,s*1.46,s*.8,i+t*6,i,i);
    w.line(c.S,c.edge,.063,x,y,0,x,y-.38,u,.57);
  }
  c.M.burst("dust",c.colors,c.p,c.some(32),r,.39,.23);
}
function sleeper(c:Art){
  const {w,t,G,A}=c,walk=c.travel*2.68;
  w.opacity=.56;
  w.push(0,.035*Math.cos(walk*2)+.074,0,-.11);
  w.egg(G,0,.493,0,.146,.231,.11);
  w.tip("#c0b6ea",0,.351,.041,.19,.57,.15);
  w.egg(G,0,.754,-.047,.125,.162,.119,-.3);
  w.egg("#827da7",0,.748,-.116,.096,.107,.065);
  for(let s=-1;s<=1;s+=2){
    w.rod(c.eye,.012,s*.023,.756,-.178,s*.069,.764,-.167,2);
    const y=.533+.062*Math.sin(t*3+s);
    w.rod(G,.051,s*.139,.594,0,s*.155,y,-.197);
    w.rod(G,.038,s*.155,y,-.197,s*.152,.599,-.372);
    w.egg(ivory,s*.152,.592,-.397,.034,.029,.074);
    w.egg(A,s*.069,.082,.096*s*Math.sin(walk),.047,.112,.061,-s*Math.sin(walk)*.58);
  }
  for(let i=0;i<5;i++){
    const u=(t*.92+i*.2)%1;
    w.chip(G,Math.cos(i*4)*.133,.33-u*.22,u*.41,.047*(1-u),.156,.039,.56,i);
  }
  w.pop(); c.halo(0,.83,-.09,.38,G,.34);
}
function night(c:Art){
  const {w,t,G,P,kind,e:{r}}=c;
  if(kind==="wave"){
    for(let i=0;i<6;i++){
      const a=i*tau/6+t*.61;
      c.arc(Math.cos(a)*r*.68,Math.sin(a)*r*.68,0,.56,a,4.67,G,.085,.66);
    }
    c.M.burst("feather",c.colors,c.p,c.some(32),r,.66,.064);
  }else{
    w.drum(P,0,0,0,.067,.23);
    w.egg(G,0,.099,0,.096,.111,.096);
    w.tip(c.A,0,.187,0,.146,.186);
    w.hoop(brass,0,.102,0,.147);
    if(kind==="pulser")c.arc(0,.24,0,.18,t,4,G,.039);
  }
}
function coil(c:Art,prongs:number){
  const {w,kind,t,A,G}=c;
  w.push(0,kind==="mark" ? .22:kind==="pulser" ? .12:0,0,0,t*2);
  w.drum(iron,0,0,0,.084,.29);
  for(let i=-2;i<=2;i++)w.hoop(i%2?copper:A,0,i*.043,0,.086);
  for(let i=0;i<prongs;i++){
    const a=i*tau/prongs;
    w.push(0,0,0,0,a);
    w.rod(brass,.017,.047,.12,0,.132,.225,0);
    w.egg(G,.132,.225,0,.031);
    w.line(c.S,G,.031,.132,.225,0,.07,.236+.043*Math.sin(t*54+i),.02);
    w.line(c.S,A,.042,.07,.236+.043*Math.sin(t*54+i),.02,0,.29,0);
    w.pop();
  }
  c.halo(0,.221,0,.241,A);
  w.pop();
}
function buoy(c:Art){
  const {w,A,G,t,kind,P}=c;
  w.drum(P,0,0,0,.143,.29);
  for(let i=-1;i<=1;i+=2){
    w.hoop(ivory,0,i*.086,0,.149);
    w.drum(A,0,i*.143,0,.158,.061);
    w.drum(brass,0,i*.19,0,.058,.049);
  }
  if(kind==="guide"){
    w.hoop(A,0,0,0,.233,half+.18*Math.sin(t*5));
    w.egg(G,0,0,-.149,.078);
    w.hoop(brass,0,0,-.173,.084,0);
    w.rod(iron,.012,0,.16,0,0,.389,0);
    w.egg(c.eye,0,.393,0,.034);
    c.arc(0,.038,-.16,.29,t*4,2.4,G,.033);
  }
}
function dart(c:Art){
  const {w,A,G}=c;
  w.push(0,c.kind==="pulser" ? .17:0,0,c.kind==="pulser" ? .99:c.pitch);
  w.drum(iron,0,0,0,.028,.54,half);
  w.tip(brass,0,0,-.29,.059,.148,-half);
  for(let i=0;i<3;i++){
    w.push(0,0,0,0,0,i*tau/3);
    w.chip(A,0,.042,.19,.015,.078,.119,-.41);
    w.pop();
  }
  w.egg(G,0,0,.27,.041);
  c.halo(0,0,.27,.19);
  w.pop();
}
function signal(c:Art,express=false){
  const {w,P,A,phase,t,e:{r}}=c;
  // Express can arrive at half time. Flash a preliminary signal and
  // sweep a headlamp through that window as well as the regular one.
  const early=express && c.age<=c.life*.5;
  const ready=phase>.66 || (early && phase>.31);
  const lamp=ready?"#ff4528":"#ffc141";
  w.drum(iron,0,.64,0,.046,1.28);
  w.box(P,0,1.08,0,.286,.58,.192);
  for(let s=-1;s<=1;s+=2){
    w.drum(brass,0,1.08+s*.136,0,.114,.207,half);
    w.drum(s===(ready?1:-1)?lamp:iron,0,1.08+s*.136,0,.086,.228,half,0,2);
    w.rod(c.edge,.02,s*.57,.025,-1.99,s*.57,.025,1.99);
  }
  c.halo(0,1.08+(ready ? .136:-.136),0,.36,lamp);
  w.box(A,.227,1.411,0,.514,.068,.042,0,0,.42*(1-phase));
  if(!c.lead)return;
  const d=((early?c.life*.5:c.life)-c.age)*16-1.12;
  if(d>r+.65)return;
  if(early){
    c.halo(0,.85,d,.65,A,.7);
    for(let s=-1;s<=1;s+=2)w.line(c.S,A,.054,0,.85,d,s*.61,.09,d-1.62,.42);
    return;
  }
  // Only the next signal draws the train. On removal the next mark
  // takes over, one track interval further on.
  w.push(0,0,d);
  w.opacity=.34;
  w.box(iron,0,.39,1,.97,.21,2.45);
  w.drum(P,0,.811,.74,.411,1.71,half);
  w.drum(brass,0,.811,-.13,.347,.081,half);
  w.drum(iron,0,.811,-.182,.281,.042,half);
  w.drum(A,0,.846,-.221,.127,.065,half,0,3);
  c.halo(0,.85,-.25,.52,A,.52);
  w.drum(iron,0,1.26,.29,.122,.397);
  w.drum(brass,0,1.452,.29,.169,.077);
  for(let j=0;j<4;j++){
    const u=(t*3+j*.25)%1;
    c.halo(0,1.52+.49*u,.29+1.36*u,.19+.21*u,ivory,.26*(1-u));
    w.hoop(brass,0,.811,.04+j*.29,.398,0);
  }
  w.box(P,0,.88,1.68,.961,1.03,.82);
  w.box(iron,0,1.428,1.68,1.14,.103,1.01);
  for(let s=-1;s<=1;s+=2){
    w.box(A,s*.486,1.1,1.675,.024,.32,.44);
    w.box(c.edge,s*.494,.49,1,.027,.059,2.32);
    for(let j=0;j<3;j++){
      w.drum(iron,s*.489,.27,.22+.68*j,.264,.12,0,half);
      w.drum(copper,s*.489,.27,.22+.68*j,.175,.134,0,half);
    }
    w.box(brass,s*.58,.27+.085*Math.sin(t*43),.92,.025,.041,1.53);
  }
  c.sparks(0,.12,.24,56,2.4);
  w.pop();
}
function trolley(c:Art){
  const {w,A,P}=c;
  wheels(c,.12,-.212,.117);wheels(c,.12,.212,.117);
  w.box(P,0,.204,0,.466,.123,.619);
  w.box(A,0,.268,0,.488,.028,.644);
  w.drum(iron,0,.412,0,.058,.31);
  w.box(copper,0,.552,0,.45,.043,.05,0,0,Math.sin(c.travel*4)*.39);
  w.drum(brass,0,.38,-.153,.129,.196,half);
  w.drum(c.eye,0,.38,-.255,.091,.03,half,0,c.lit);
}
export const scouts:Catalogue={
  "Wall Tap":{accent:"gravel",draw:c=>lance(c,"piston")}, Spall:{accent:"gravel",draw:c=>rubble(c)},
  Shake:{accent:"gravel",draw:c=>rubble(c)},Earthwork:{accent:"gravel",draw:c=>rubble(c,true)},
  Sleepwalker:{accent:"dream",draw:sleeper},"Tucked In":{accent:"dream",draw:c=>{
    c.w.egg(c.P,0,0,0,.114,.127,.107);c.arc(0,0,0,.159,.32,5,c.G,.054);c.w.hoop(c.A,0,0,0,.139);
  }},"Night Light":{accent:"dream",draw:night},"Lights Out":{accent:"dream",draw:night},
  Badger:{accent:"fur",draw:c=>beast(c,"badger")},Terrier:{accent:"fur",draw:c=>beast(c,"terrier")},
  Magpie:{accent:"fur",draw:c=>bird(c,false)},Boar:{accent:"fur",draw:c=>beast(c,"boar")},
  "Blown Fuse":{accent:"arc",draw:c=>coil(c,4),figure:4},"Arc Flash":{accent:"arc",draw:c=>coil(c,2),figure:8},
  "Trip Switch":{accent:"arc",draw:c=>coil(c,3),figure:3},Blackout:{accent:"arc",figure:14},
  Poultice:{accent:"leaf",figure:5},Hound:{accent:"leaf",draw:c=>beast(c,"hound")},
  Swift:{accent:"leaf",draw:c=>bird(c,true)},Hornets:{accent:"leaf",draw:c=>swarm(c)},
  "Drift Glass":{accent:"sonar",draw:buoy},"Depth Charge":{accent:"sonar",draw:buoy,figure:10},
  Sounding:{accent:"sonar",draw:dart,figure:3},Harpoon:{accent:"sonar",draw:c=>lance(c,"barb")},
  "Track Car":{accent:"train",draw:trolley},
  Clapper:{accent:"train",draw:c=>{
    c.w.tip(brass,0,.019,0,.126,.193);c.w.egg(c.G,0,-.099,0,.051);
    c.w.hoop(c.A,0,-.072,0,.123);c.w.hoop(c.P,0,.12,0,.066,0);
  }},
  Express:{accent:"train",draw:c=>signal(c,true),figure:6},"Night Train":{accent:"train",draw:signal,figure:9},
};
