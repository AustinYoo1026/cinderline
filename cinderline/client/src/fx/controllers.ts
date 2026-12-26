import { type Art, type Catalogue, point } from "./crew-art.js";
import { Finish } from "./surfaces.js";
import { brass, copper, half, iron, ivory, tau } from "./workshop.js";

function orbits(c:Art,fall=false){
  const {w,t,phase,kind,A,P,G}=c;
  const y=fall ? .37+5*(1-phase*phase):kind==="mark" ? .82:0;
  w.push(0,y,0,0,t,0,kind==="mark"?1:.57);
  w.chip(fall?copper:P,0,0,0,.28,.28,.28,t,t);
  w.hoop(G,0,0,0,.29,half,0,0,2);
  for(let i=0;i<3;i++){
    const r=.42+i*.186;
    w.push(0,0,0,.39+i*.71,t*.68+i,.32);
    w.hoop(A,0,0,0,r,0);
    const a=t*(2+i),x=Math.cos(a)*r,Y=Math.sin(a)*r;
    w.egg(i%2?G:brass,x,Y,0,.077);
    c.halo(x,Y,0,.17);
    c.arc(0,0,0,r,a-1,1,G,.022,.64,7);
    w.pop();
  }
  w.pop();
  if(fall)w.line(c.S,G,.048,0,y,0,0,y+1.5,0);
}
function worksite(c:Art){
  const {w,kind,P,A,phase}=c;
  if(kind==="mark"){
    const y=.49+4.7*(1-phase*phase);
    w.opacity=.39;
    w.egg(iron,0,y,0,.63);
    w.hoop(A,0,y,0,.61);
    for(let i=0;i<8;i++)w.hoop(i%2?iron:copper,0,y+.67+i*.22,0,.138,0,i*half);
    c.halo(0,y-.59,0,.49);
  }else if(kind==="smokeseed"){
    for(let i=0;i<5;i++)w.box(i%2?P:A,0,i*.04,0,.41,.043,.28,0,.09*Math.sin(i+c.t));
    w.box(iron,0,.082,0,.075,.245,.32);
    c.sparks(0,.15,0,13,1);
  }else if(kind==="lob"){
    w.drum(P,0,0,0,.117,.24);
    for(let i=-1;i<=1;i+=2)w.hoop(A,0,i*.11,0,.117);
    w.hoop(iron,0,.13,0,.123,0);
    w.egg("#37202a",0,.108,0,.11,.035,.11);
    c.sparks(0,.12,0,23,1.42);
  }else{
    const r=c.e.r;
    for(let i=0;i<24;i++){
      const a=i*2.4,d=Math.sqrt((i+.4)/24)*r*.92;
      const x=Math.sin(a)*d,z=Math.cos(a)*d;
      w.chip(i%4?"#67453a":A,x,c.elevation(x,z)+.051,z,.15,.089,.18,a,0,a);
    }
    floorSpray(c,A,1.82);
  }
}
function floorSpray(c:Art,color:string,v:number){
  for(let i=c.some(26);i>0;i--){
    const a=Math.random()*tau,r=Math.sqrt(Math.random())*c.e.r;
    const x=Math.cos(a)*r,z=Math.sin(a)*r,y=c.elevation(x,z);
    const p=c.w.point(point,x,y+.04,z);
    c.M.add("spark",color,p.x,p.y,p.z,.24,v,0,.57,.024,3);
  }
}
function water(c:Art){
  const {w,P,A,G,kind,t,e:{r}}=c;
  if(kind==="lob"){
    w.egg(A,0,0,0,.12,.14,.12);
    w.hoop(brass,0,0,0,.13,0,t*4);
    w.hoop(c.eye,0,0,0,.124,half);
    w.drum(P,0,.124,0,.057,.058);
    w.hoop(brass,0,.18,0,.043,0);
    c.M.burst("glow",c.colors,c.p,c.some(14),.73,.32,.055);
  }else if(kind==="zone"){

    for(let i=0;i<4;i++){
      const a=t*1.8+i*half;
      const d=r*(.83-i*.147);
      let X=0,Y=0,Z=0;
      for(let j=0;j<=12;j++){
        const u=a+j*.139,x=d*Math.cos(u),z=d*Math.sin(u),y=c.elevation(x,z)+.064;
        if(j)w.line(c.S,G,.012+.004*j,X,Y,Z,x,y,z,.48);
        X=x;Y=y;Z=z;
      }
    }
    floorSpray(c,G,1.24);
  }else{
    for(let i=0;i<3;i++){
      const phase=t*3+i*2;
      let Y=0,X=0,Z=0;
      for(let j=0;j<=22;j++){
        const x=(j/11-1)*r*.91,y=.27*Math.sin(x*2+phase)+(i-1)*r*.26,z=.2*Math.cos(phase+x);
        if(j)w.line(c.S,i===1?G:A,.107,X,Y,Z,x,y,z,.6);
        if((j+i)%3===0)c.halo(x,y,z,.18,G,.43);
        X=x;Y=y;Z=z;
      }
    }
    c.M.burst("glow",c.colors,c.p,c.some(47),3,.41,.084);
  }
}
function sound(c:Art){
  const {w,P,A,G,t,kind,e:{r}}=c;
  if(kind==="wave"){
    for(let i=-15;i<=15;i++){
      const x=i*r/16,h=.14+Math.abs(Math.sin(t*10+i*.37)*Math.cos(i*.73))*r*.49;
      w.line(c.S,i%2?A:G,.054,x,-h,0,x,h,0,.67);
      w.chip(A,x,h,0,.038,.057,.046);
    }
    c.arc(0,0,0,r*.8,t*3,4,G,.036);
  }else{
    const bell=kind==="lob";
    w.box(P,0,0,0,.26,.235,.2);
    w.hoop(A,0,0,-.113,.099,0);
    w.tip(iron,0,0,-.093,.098,.065,half);
    w.egg(G,0,0,-.132,.043+.009*Math.sin(t*19));
    if(!bell){
      w.drum(brass,0,.12,0,.062,.116);
      c.M.burst("dust",c.colors,c.p,c.some(14),.45,.42,.14);
    }else{
      for(let i=0;i<5;i++)w.box(i%2?ivory:iron,0,i*.042-.084,.107,.215,.04,.027);
    }
  }
}
function flask(c:Art,wide=false){
  const {w,P,A,G,t,kind,e:{r}}=c;
  if(kind==="zone"){
    for(let i=0;i<32;i++){
      const phase=(t*.88+i*.391)%1, a=i*2.4,d=Math.sqrt((i+.42)/32)*r*.9;
      const x=Math.cos(a)*d,z=Math.sin(a)*d,s=(.05+.13*phase)*Math.min(1,8*(1-phase));
      const y=c.elevation(x,z);
      w.egg(i%2?A:"#c4844a",x,y+.042,z,s,s*(.73+.55*phase),s);
      w.egg(G,x-s*.26,y+.046+s*.83,z,s*.34,s*.15,s*.34);
      if(i%4===0)c.S.draw(w.point(point,x,y+.14+phase*.35,z),point,.48,A,.4*(1-phase),2,i+t*.55);
    }
    floorSpray(c,G,1.37);
  }else{
    w.push(0,0,0,0,0,0,wide?1.53:1);
    w.egg(A,0,-.038,0,.116,.112,.116);
    w.drum(P,0,.076,0,.053,.142);
    w.drum(brass,0,.135,0,.067,.033);
    w.drum(copper,0,.164,0,.042,.032);
    w.hoop(c.edge,0,-.096,0,.107);
    w.box(iron,0,-.03,-.11,.073,.073,.019,0,0,.785);
    w.egg(G,0,-.03,-.124,.019);
    if(wide)w.hoop(iron,0,0,0,.146,0);
    w.pop();
  }
}
export const controllers:Catalogue={
  Tide:{accent:"stars",draw:c=>orbits(c)},Meteor:{accent:"stars",draw:c=>orbits(c,true),figure:11},
  Eclipse:{accent:"stars",draw:c=>orbits(c)}, Meridian:{accent:"stars"},
  "Pep Whistle":{accent:"gravel",zone:Finish.Hazard,figure:5},
  "Hot Tar":{accent:"fire",zone:Finish.Tar,draw:worksite},
  "Dust Sheet":{accent:"gravel",draw:worksite},"Wrecking Ball":{accent:"gravel",zone:Finish.Crater,draw:worksite},
  Undertow:{accent:"foam",zone:Finish.Water,draw:water},Weir:{accent:"foam"},
  "Diving Bell":{accent:"foam",draw:c=>{water(c);c.w.hoop(c.P,0,-.091,0,.143);}},
  Floodgate:{accent:"foam",draw:water},
  Encore:{accent:"music",draw:sound,figure:6},Duet:{accent:"music",figure:2},
  "Fog Machine":{accent:"music",draw:sound},Feedback:{accent:"music",draw:sound},
  "Acid Bath":{accent:"lime",zone:Finish.Acid,draw:c=>flask(c)},
  "Lime Pit":{accent:"lime",draw:c=>{flask(c);c.w.hoop(c.P,0,0,0,.127,0);}},
  "Hide Rack":{accent:"lime"},"The Vat":{accent:"lime",draw:c=>flask(c,true)},
};
