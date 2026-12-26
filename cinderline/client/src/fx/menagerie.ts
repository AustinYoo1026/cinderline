import type { Art } from "./crew-art.js";
import { brass, copper, half, iron, ivory, tau } from "./workshop.js";

type Beast = "badger"|"terrier"|"boar"|"hound";
const coats={
  badger:["#424853","#222635",.24,.19,.146,.32],
  terrier:["#f2d7aa","#9b4827",.32,.133,.129,.239],
  boar:["#6d4232","#342630",.37,.239,.235,.358],
  hound:["#385b3b","#193531",.425,.143,.163,.331],
} as const;

// Shoulder, hock, toe. Opposing diagonal pairs trot; the boar and
// hound gather the hindquarters under the body in a bounding gait.
export function beast(c:Art,type:Beast){
  const {w,travel,t,kind,A}=c,[fur,dark,y,wide,h,long]=coats[type];
  const boar=type==="boar",dog=type==="hound",badger=type==="badger",dig=badger && kind==="mark";
  const step=badger?t*(dig?26:14):travel*(boar?2.8:dog?3.1:4);
  const bounce=Math.abs(Math.sin(step))*.046;
  const lift=badger?(dig?-.34*c.phase:-.15):0;
  w.push(0,lift,0,dig?-.61:badger?c.pitch:0);
  w.push(0,y+bounce,0,.056*Math.sin(step));
  w.egg(fur,0,0,0,wide,h,long);
  w.egg(boar?dark:fur,0,.039,-long*.48,wide*1.03,h*1.08,long*.6);
  w.egg(badger?ivory:dark,0,h*.44,long*.49,wide*.79,h*.62,long*.47,.22);
  // Collar and enamel tag.
  w.drum(A,0,.058,-long*.74,wide*.84,.055,half+.39);
  w.egg(brass,0,-.048,-long*.84,.035);
  if(boar || dog){
    for(let j=0;j<7;j++){
      const z=(j-4)*.069;
      w.chip(boar?dark:A,0,h*(1.08-.044*j),z,.042,.136-j*.009,.059,.69);
    }
  }
  // Head, blaze and muzzle.
  w.push(0,boar ? .051:badger ? .036:dog ? .156:.143,-long*.91,-.11+.06*Math.sin(t*6));
  const face=boar ? .186:badger ? .138:.121;
  w.egg(badger?ivory:fur,0,0,0,face,face,face*1.13);
  const muzzle=dog ? .19:boar ? .204:.136;
  w.egg(badger?ivory:boar?"#99513e":dog?"#96a85c":ivory,0,-.042,-muzzle,face*.65,face*.49,muzzle*.64);
  w.egg(boar?"#382328":iron,0,-.018,-muzzle*1.57,face*(boar ? .55:.32),face*(boar ? .36:.23),.035);
  for(let s=-1;s<=1;s+=2){
    if(badger)w.egg(dark,s*.071,.038,-.079,.043,.099,.098,.5,s*.17);
    if(boar){
      w.tip(ivory,s*.117,-.021,-.218,.037,.17,-.34,-s*.48);
      w.egg("#a16658",s*.051,-.018,-.351,.019);
    }
    if(!dog && !boar && !badger && s===1)w.egg(dark,.064,.027,-.084,.061,.081,.054);
    if(badger)w.egg(dark,s*.109,.091,.019,.045,.048,.032);
    else if(dog)w.egg(dark,s*.124,-.012,.046,.041,.094,.158,-.52);
    else w.tip(dark,s*face*.66,face*.865,.017,face*.47,face*.98,.24,-s*(boar ? .64:.39));
    w.egg(iron,s*face*.57,.018,-face*.93,.034);
    w.egg(c.eye,s*face*.57,.021,-face*1.08,.019,.021,.014,0,0,0,c.lit);
  }
  w.pop();
  const wag=.18*Math.sin(t*12);
  if(boar)w.hoop(dark,0,.072,long+.026,.049,0,half);
  else{
    w.push(0,h*.29,long*.8,dog ? .21:badger ? .03:-.96,wag);
    const tail=dog ? .42:badger ? .136:.246;
    w.egg(fur,0,0,tail*.42,.052,.048,tail*.64);
    w.egg(dog?A:ivory,0,0,tail,.043,.041,.077);
    w.pop();
  }
  w.pop();
  for(let s=-1;s<=1;s+=2)for(let k=-1;k<=1;k+=2){
    const phase=step+(s<0?(boar||dog ? .86:Math.PI):0)+(k<0?Math.PI:0);
    const reach=Math.sin(phase),up=Math.max(0,Math.cos(phase)), x=s*wide*.63,z=k*long*.55;
    const foot=z+reach*y*.49,ankle=.054+up*y*.38,knee=z+reach*y*.24+k*.061;
    w.egg(fur,x,y*.72+bounce,z,wide*.39,y*.39,wide*.49,-reach*.42);
    w.rod(fur,wide*.29,x,y*.81+bounce,z,x,y*.47,knee);
    w.rod(dark,wide*.216,x,y*.47,knee,x,ankle,foot);
    w.egg(boar?iron:badger?dark:ivory,x,ankle-.016,foot-.027,wide*.31,.037,.077);
    if(badger)w.tip(ivory,x,ankle-.028,foot-.086,.024,.072,-half);
  }
  w.pop();
  if(dig || travel>.1)c.M.burst("dust",c.colors,c.p,c.some(dig?32:9),dig?1.24:.45,.32,dig ? .18:.117);
}

export function bird(c:Art,swift:boolean){
  const {w,t,A,eye}=c;
  const ink=swift?"#1a443c":"#1b2430",tips=swift?"#bed86b":"#387588";
  const flap=Math.sin(t*(swift?22:16));
  w.push(0,.052*flap+(c.kind==="pulser" ? .24:0),0,c.pitch*.55);
  w.egg(ink,0,0,0,.103,.093,.217);
  w.egg(swift?A:ivory,0,-.041,-.009,.094,.072,.143);
  w.egg(ink,0,.075,-.172,.099);
  w.tip(swift?brass:iron,0,.061,-.292,.041,.149,-half);
  for(let s=-1;s<=1;s+=2){
    w.egg(eye,s*.074,.089,-.235,.019,.019,.021,0,0,0,c.lit);
    w.push(s*.065,.034,0,0,0,s*(flap*.77+.13));
    w.egg(ink,s*.119,0,.009,.183,.043,.132,0,s*.21);
    w.egg(swift?A:ivory,s*.146,.026,0,.127,.025,.067,0,s*.27);
    w.push(s*.234,0,0,0,0,s*.29*Math.sin(t*17-1));
    for(let i=0;i<6;i++){
      const length=(swift ? .34:.25)-i*.023;
      w.chip(i<2?tips:ink,s*length*.69,0,i*.042-.026,length,.021,.055,0,-s*(.33+i*.086));
    }
    w.pop();w.pop();
    w.egg(tips,s*(swift ? .082:.035),.013,swift ? .236:.307,.042,.022,swift ? .186:.237,-.21,s*(swift ? .45:.09));
    w.rod(brass,.01,s*.047,-.08,0,s*.049,-.14,.05+.022*s*flap);
    w.rod(iron,.012,s*.049,-.14,.05+.022*s*flap,s*.049,-.16,.009);
  }
  w.pop();
}
export function swarm(c:Art,tin=false){
  const {w,t,A,P,e:{r}}=c;
  for(let i=0;i<(tin?15:8);i++){
    const a=i*2.4+t*(tin?1.4:5.6),d=tin?r*(.24+.68*(i/15)):.13+.18*Math.sin(i*2);
    w.push(Math.cos(a)*d,(tin ? .38:0)+.17*Math.sin(2*a+i),Math.sin(a)*d,.24*Math.cos(a),Math.PI-a,.23,tin?1.25:i===0?1.24:.79);
    w.egg(tin?P:"#ffbb29",0,0,.034,.052,.051,.102);
    w.drum(iron,0,0,.064,.053,.035,half);
    w.tip(iron,0,0,.146,.021,.061,half);
    w.egg(iron,0,0,-.059,.048);
    for(let s=-1;s<=1;s+=2){
      w.egg(c.eye,s*.025,.008,-.094,.016);
      w.egg(tin?brass:A,s*.081,.042+.038*Math.sin(t*58+i),.013,.105,.012,.047,0,-s*.32,s*Math.sin(t*58+i)*.6);
    }
    w.pop();
  }
}
export function basket(c:Art){
  const {w,age}=c;
  for(let i=0;i<6;i++)w.hoop(i%2?"#b27343":"#e3ae61",0,.024+.038*i,0,.171+.008*i);
  for(let i=0;i<14;i++){
    const a=i*tau/14;
    w.rod(copper,.014,.17*Math.cos(a),0,.17*Math.sin(a),.211*Math.cos(a),.235,.211*Math.sin(a));
  }
  w.hoop(age>=6?c.eye:brass,0,.242,0,.217);
  w.hoop(brass,0,.214,0,.206,0);
  w.egg(c.A,0,.117,0,.165,.066,.165);
  if(age>=6)c.halo(0,.23,0,.38);
}
