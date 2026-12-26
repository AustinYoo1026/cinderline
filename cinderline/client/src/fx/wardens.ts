import type { Art, Catalogue } from "./crew-art.js";
import { dragNet } from "./barriers.js";
import { Finish } from "./surfaces.js";
import { door } from "./duelists.js";
import { lance } from "./scouts.js";
import { swarm } from "./menagerie.js";
import { brass, copper, half, iron, ivory, tau } from "./workshop.js";

function service(c:Art){
  const {w,P,A,G,t}=c;
  w.drum(P,0,.069,0,.243,.132);
  w.hoop(brass,0,.132,0,.235);
  w.drum(brass,0,.331,0,.071,.421);
  w.box(P,0,.585,0,.25,.372,.123);
  w.box(A,0,.585,0,.218,.335,.145);
  for(let s=-1;s<=1;s+=2){
    w.drum(iron,0,.55,s*.083,.092,.04,half);
    w.drum(brass,0,.55,s*(.119+.009*Math.sin(t*4)),.072,.052,half);
    w.hoop(c.edge,0,.55,s*.143,.071,0,0,0,c.lit);
    w.rod(G,.013,s*.05,.666,.077,0,.714,.077);
  }
  c.halo(0,.548,0,.24);
}
function rug(c:Art){
  if(c.kind==="zone")return;
  const {w,P,A}=c;
  w.box(P,0,.018,-.11,.56,.024,.32);
  w.drum(P,0,.107,.065,.104,.567,0,half);
  for(let s=-1;s<=1;s+=2){
    w.drum(A,s*.224,.107,.065,.106,.038,0,half);
    w.drum(brass,s*.285,.107,.065,.073,.008,0,half);
    w.drum(P,s*.291,.107,.065,.044,.009,0,half);
    w.box(A,s*.226,.032,-.124,.035,.009,.283);
  }
  for(let i=-6;i<=6;i++)w.rod(ivory,.008,i*.041,.02,-.262,i*.041,.02,-.342);
}
function lock(c:Art,iris=false){
  const {w,A,P,t}=c;
  w.drum(P,0,.06,0,.149,.109);
  w.hoop(A,0,.111,0,.149);
  if(iris){
    for(let i=0;i<7;i++){
      w.push(0,0,0,0,i*tau/7+t*.58);
      w.box(i%2?brass:iron,.074,.123,0,.116,.018,.058,0,.76);
      w.pop();
    }
    w.egg(c.eye,0,.131,0,.039);
  }else{
    w.hoop(brass,0,.179,0,.092,0);
    w.box(A,0,.128,0,.217,.135,.092);
    w.drum(iron,0,.139,0,.033,.105,half);
    w.box(P,0,.107,0,.038,.057,.106);
    w.egg(c.eye,0,.139,-.058,.019);
  }
}
function watch(c:Art){
  const {w,A,P,t}=c;
  w.drum(P,0,.064,0,.158,.117);
  w.drum(brass,0,.47,0,.034,.83);
  w.drum(iron,0,.31,0,.064,.432);
  w.push(0,.91,0,0,t*half);
  w.drum(P,0,0,0,.105,.314,half);
  w.drum(A,0,0,-.115,.146,.107,half);
  w.egg(c.eye,0,0,-.162,.105,.105,.056,0,0,0,c.lit);
  w.hoop(iron,0,0,-.179,.118,0);
  c.halo(0,0,-.21,.26);
  w.pop();
}
function bell(c:Art){
  const {w,A}=c;
  for(let s=-1;s<=1;s+=2){
    w.drum(iron,s*.224,.121,0,.02,.24);
    w.egg(A,s*.224,.235,0,.049);
    w.rod(ivory,.009,s*.224,.21,0,0,.164,0);
  }
  w.tip(brass,0,.139,0,.089,.159);
  w.egg(c.eye,0,.055,0,.038);
  w.hoop(copper,0,.061,0,.094);
}
function cast(c:Art){
  const {w,A,P,t}=c;
  w.egg(P,0,0,0,.11,.157,.11);
  for(let i=0;i<6;i++){
    w.hoop(ivory,0,0,0,.138,0,i*tau/12);
    const a=i*tau/6;
    w.egg(A,.136*Math.cos(a),.09,.136*Math.sin(a),.032);
  }
  w.hoop(brass,0,.174,0,.048,0,t);
}
function winding(c:Art,y:number){
  const {w,t,A}=c;
  w.drum(brass,0,y,0,.014,.123);
  for(let s=-1;s<=1;s+=2)w.hoop(A,s*.055*Math.cos(t*3),y+.077,-s*.055*Math.sin(t*3),.054,0,t*3);
}
function mouse(c:Art){
  const {w,P,A,t}=c;
  w.egg(P,0,.106,0,.112,.106,.17);
  w.tip(A,0,.093,-.147,.089,.21,-half);
  w.egg(c.eye,0,.091,-.252,.026);
  for(let s=-1;s<=1;s+=2){
    w.drum(A,s*.093,.197,-.076,.064,.034,half);
    w.drum(copper,s*.093,.197,-.094,.044,.011,half);
    w.egg(c.eye,s*.062,.139,-.155,.019);
    w.drum(iron,s*.101,.057,0,.056,.033,0,half);
  }
  w.rod(copper,.011,0,.074,.144,.043*Math.sin(t*5),.045,.346);
  winding(c,.243);
}
function soldier(c:Art){
  const {w,A,P}=c;
  w.drum(A,0,.039,0,.222,.076);
  for(let s=-1;s<=1;s+=2){
    w.box(iron,s*.085,.123,-.034,.105,.092,.176);
    w.drum(A,s*.085,.233,0,.053,.245);
    w.egg(P,s*.184,.549,0,.072);
    w.rod(copper,.055,s*.18,.533,0,s*.114,.459,-.184);
  }
  w.drum("#a3392a",0,.466,0,.151,.277);
  w.drum(iron,0,.365,0,.155,.054);
  for(let i=0;i<3;i++)w.egg(P,0,.427+i*.062,-.153,.02);
  w.egg(ivory,0,.714,0,.131);
  w.drum(A,0,.895,0,.146,.174);
  w.drum(P,0,.821,0,.155,.03);
  w.box(iron,0,.803,-.109,.314,.025,.19);
  w.egg(P,0,.907,-.14,.043);
  for(let s=-1;s<=1;s+=2){
    w.egg(c.eye,s*.058,.734,-.116,.024,.024,.023,0,0,0,c.lit);
    w.egg(iron,s*.034,.677,-.131,.049,.016,.018,0,0,s*.29);
  }
  w.box(copper,.126,.504,-.174,.103,.11,.36);
  w.drum(iron,.126,.544,-.372,.041,.436,half);
  w.drum(brass,.126,.544,-.578,.053,.056,half);
  w.drum(c.eye,.126,.544,-.61,.034,.014,half);
  w.push(0,.01,.187,half);winding(c,0);w.pop();
}
function clock(c:Art){
  const {w,P,A,age}=c;
  w.drum(A,0,.042,0,.233,.082);
  w.drum(P,0,.294,0,.234,.178,half);
  w.drum(ivory,0,.294,0,.202,.191,half);
  for(let j=0;j<12;j++){
    const a=j*tau/12;
    w.drum(iron,Math.sin(a)*.169,.294+Math.cos(a)*.169,0,.012,.202,half);
  }
  for(let s=-1;s<=1;s+=2){
    w.egg(copper,s*.164,.503,0,.091,.067,.091,0,0,-s*.34);
    w.rod(c.edge,.012,0,.294,s*.105,.146*Math.sin(age*tau),.294+.146*Math.cos(age*tau),s*.105,1.8);
  }
  winding(c,.563);
}
function hive(c:Art){
  if(c.kind==="zone"){swarm(c,true);return;}
  for(let i=0;i<5;i++)c.w.drum(i%2?c.P:c.A,0,.04*i+.031,0,.16-.018*Math.abs(2-i),.042);
  c.w.drum(iron,0,.1,-.139,.041,.06,half);
  winding(c,.264);
}
function tonic(c:Art){
  if(c.kind==="zone")return;
  const {w,A,P}=c;
  w.box(A,0,0,0,.178,.211,.142);
  w.drum(P,0,.132,0,.069,.062);
  w.drum(copper,0,.173,0,.073,.037);
  w.box(P,0,0,0,.108,.035,.149);
  w.box(P,0,0,0,.035,.109,.15);
}
function cuffs(c:Art){
  const {w,P,A}=c;
  for(let s=-1;s<=1;s+=2){
    w.hoop(A,s*.147,.054,0,.119,half+s*.26);
    w.box(P,s*.051,.068,0,.082,.071,.104);
    w.egg(brass,s*.063,.107,0,.022);
  }
  w.hoop(brass,0,.071,0,.047,0);
}
function post(c:Art){
  const {w,A,P,t}=c;
  w.drum(P,0,.066,0,.183,.135);
  w.drum(iron,0,.521,0,.064,.87);
  for(let i=0;i<4;i++)w.drum(brass,0,.186+i*.19,0,.074,.027);
  w.push(0,.929,0,0,t*2);
  w.box(A,0,0,0,.52,.043,.073);
  for(let s=-1;s<=1;s+=2){
    w.rod(brass,.01,s*.214,0,0,s*.214,-.189,0);
    w.egg(brass,s*.214,-.196,0,.088,.023,.088);
    w.egg(c.eye,s*.214,-.165,0,.039);
  }
  w.egg(c.eye,0,.076,0,.069,.109,.069,0,0,0,c.lit);
  c.halo(0,.091,0,.27);
  w.pop();
}
function forge(c:Art,rose=false){
  const {w,e:{r},kind,A,G,t}=c;
  if(kind==="zone"){
    for(let i=0;i<84;i++){
      const a=i*2.4,d=r*.96*Math.sqrt(i/84),h=.14+.098*Math.sin(a+t*3);
      const x=d*Math.sin(a),z=d*Math.cos(a),y=c.elevation(x,z);
      w.tip(i%4?A:G,x,y+.04+h*.5,z,.04,h,.17*Math.sin(i));
      w.drum(iron,x,y+.056,z,.057,.034);
    }
  }else if(kind==="wall"){
    if(!c.e.still)return;
    const {len:L,h:H}=c.e;
    for(let j=0;j<Math.floor(L*3);j++){
      const x=j/3+.166-L/2;
      w.rod(iron,.027,x,0,0,x,H,0);
      w.tip(A,x,H-.14,0,.075,.28);
    }
  }else{
    w.drum(iron,0,.026,0,.163,.052);
    for(let j=0;j<9;j++){
      const a=j*tau/9;
      w.push(Math.sin(a)*.109,.115,Math.cos(a)*.109,rose ? .84:.11,a);
      if(rose)w.chip(j%2?copper:G,0,0,0,.052,.131,.037);
      else w.tip(A,0,0,0,.029,.161);
      w.pop();
    }
    w.egg(c.eye,0,.107,0,.061);
    if(rose)c.sparks(0,.156,0,9,1.26);
  }
}
export const wardens:Catalogue={
  "Loose Rug":{accent:"gold",draw:rug,zone:Finish.Rug},
  "House Pistol":{accent:"gold",figure:6},"Service Lift":{accent:"gold",draw:service,figure:4},
  "The Management":{accent:"gold",zone:Finish.Brocade,figure:5},
  Latch:{accent:"key",draw:c=>lock(c)},Shutter:{accent:"key",draw:c=>lock(c,true)},
  Peephole:{accent:"key",draw:watch},"Master Key":{accent:"key",figure:12},
  "Drag Net":{accent:"rope",draw:dragNet},"Bell Line":{accent:"rope",draw:bell},
  "Cast Net":{accent:"rope",draw:cast,figure:12,castMesh:true},"Haul In":{accent:"rope",draw:c=>lance(c,"hook")},
  "Tin Hornets":{accent:"gear",draw:hive,zone:Finish.Clock},"Clockwork Mouse":{accent:"gear",draw:mouse},
  "Toy Soldier":{accent:"gear",draw:soldier},"Closing Time":{accent:"gear",draw:clock,figure:12},
  "Bricked Up":{accent:"mend",wall:Finish.Brick},"Cold Syrup":{accent:"mend",draw:tonic,zone:Finish.Syrup},
  Tonic:{accent:"mend",figure:4},"Second Dose":{accent:"mend",figure:8},
  "Side Door":{accent:"law",draw:c=>door(c,false),figure:4},Cuffs:{accent:"law",draw:cuffs},
  Objection:{accent:"law",draw:post,figure:3},"Above the Law":{accent:"law",figure:8},
  "Nail Bed":{accent:"iron",zone:Finish.Nails,draw:c=>forge(c)},
  Portcullis:{accent:"iron",wall:Finish.Gate,draw:c=>{forge(c);if(c.kind==="trap")c.w.hoop(c.G,0,.171,0,.147);}},
  "Spark Rose":{accent:"iron",draw:c=>forge(c,true),figure:9},"Magnet Yard":{accent:"iron",figure:14},
};
