import * as T from "three";
import { KITS, type Kit, type KitAbility } from "../../shared/src/agents.js";
import { ACT, type EntityView } from "../../shared/src/protocol.js";
import * as audio from "./audio.js";
import { buildFigure } from "./scene.js";
import type { Motes } from "./fx/particles.js";
import type { Waves } from "./fx/waves.js";
import { Art, type Design } from "./fx/crew-art.js";
import { basket } from "./fx/menagerie.js";
import { barrier } from "./fx/barriers.js";
import { duelists } from "./fx/duelists.js";
import { controllers } from "./fx/controllers.js";
import { scouts } from "./fx/scouts.js";
import { wardens } from "./fx/wardens.js";
import { strike } from "./fx/strikes.js";
import { Finish } from "./fx/surfaces.js";
import { half } from "./fx/workshop.js";

const designs=new Map<string,Design>(Object.entries({...duelists,...controllers,...scouts,...wardens}));
const byName=new Map<string,{kit:Kit;ability:KitAbility}>();
for(const kit of KITS.slice(5))for(const ability of Object.values(kit.abilities))byName.set(ability.name,{kit,ability});
export const madeBy=(name:string)=>byName.get(name);
const elsewhere=new Set(["image","smoke","rail","waystone","flashbulb","displacement","suspension","well","field","anchor","spark","shock","arc","seed","blade","gutter","lantern","knell","jarseed"]);
const originalBoom=new Set(["flash","pull","suspend","shock","slide","stoop","updraft","blade","gutter","snapped","rekindle","toll","arrive","leave","peal"]);
const trains=new Set<Art>();
const known=new Set(["lob","wave","zone","mark","pulser","basket","trap","turret","seeker","guide","beacon","wall","lance","ward","echo","wisp","smokeseed"]);

function lifetime(kind:string,kit?:Kit,ability?:KitAbility){
  if(!ability || !kit)return 0;
  const t=ability.tune;
  switch(kind){
    case "lob":case "trap":return t.fuse||0;
    case "mark":case "smokeseed":return t.wait||t.delay||0;
    case "basket":return kit.passive.tune.life;
    case "pulser":return (t.pulses-1)*t.every;
    case "lance":return .45;
    case "wave":return ability.range/ability.speed;
    case "zone":return t.patch||kit.passive.tune.burn||ability.duration;
    case "wisp":return t.health/t.perSecond;
    default:return ability.duration;
  }
}

// Consecutive marks are spawned in travel order. Derive track heading
// from the actual plan points (the transmitted yaw is the caster's).
function linkTrain(c:Art,step:number){
  for(const old of trains){
    if(old.V!==c.V || old.e.by!==c.e.by || old.age>.24)continue;
    const di=c.e.id-old.e.id;
    if(!di)continue;
    const yaw=Math.atan2((old.p.x-c.p.x)/di,(old.p.z-c.p.z)/di);
    old.yaw=c.yaw=yaw;
    c.lead=false;
    c.index=old.index+di;
    c.life+=step*c.index;
    break;
  }
  trains.add(c);
}

export function buildCrew(e:EntityView,team:number|undefined,M:Motes,V:Waves){
  const of=madeBy(e.name),kind=e.kind;
  if(elsewhere.has(kind) || (!of && (kind==="echo" || kind==="smokeseed" || kind==="wisp")))return null;
  const design=known.has(kind)?designs.get(e.name):undefined,ability=of?.ability,tune=ability?.tune;
  const root=new T.Group(),p=root.position,foe=team!==undefined && e.team!==team;
  p.set(e.x,e.y,e.z);
  if(kind==="echo" && of && ability?.kind==="decoy"){
    const f=buildFigure(of.kit.id,foe),last=p.clone();
    const pose={speed:0,crouch:0,pitch:0,alive:true,ground:true,weapon:"tern",act:ACT.none,forward:1};
    let walked=0,age=0;
    root.add(f.root);root.rotation.y=e.yaw;
    return {root,tick(x:EntityView,dt:number){
      const went=last.distanceTo(p); walked+=went;last.copy(p);age+=dt;
      if(walked>2.1){walked=0;audio.step(x);}
      pose.speed=dt>0?went/dt:0;
      f.animate(pose,dt);
      if(!foe && age>ability.duration-.8)V.ground.ring(p,.36,of.kit.look.accent,.6);
    },dispose(){
      if(age>0)M.burst("shard",[of.kit.look.glow,of.kit.look.accent],p,9,1.3,.42,.035,{rise:2});
      f.root.removeFromParent(); // the character loader owns skeleton disposal
    }};
  }

  const look=of?.kit.look;
  const c=new Art(e,M,V,look?.primary??"#304855",look?.accent??"#75ddd4",look?.glow??"#e4ffff",foe);
  const {w,S,edge,A,G}=c;
  c.life=lifetime(kind,of?.kit,ability);
  const ground=kind==="zone" || kind==="mark",wall=kind==="wall",lob=kind==="lob";
  const isTrain=kind==="mark" && !!tune?.steps;
  if(isTrain)linkTrain(c,tune!.each);
  const finish=wall ? (design?.wall??(e.r===2?Finish.Glass:e.r===1?undefined:Finish.Brick)) : kind==="zone" ? (design?.zone??Finish.Plain) : undefined;
  const surface=finish===undefined ? undefined : w.surfaces.take(e,finish,c.P,A,edge);
  let stuck=false;
  const born=performance.now();
  return {root,tick(x:EntityView,dt:number,t:number){
    if(!root.visible)return; // steering camera borrows this actor
    c.e=x; c.dt=dt;c.t=t;
    c.p.copy(p);
    const dx=p.x-c.last.x,dy=p.y-c.last.y,dz=p.z-c.last.z,travel=Math.sqrt(dx*dx+dy*dy+dz*dz);
    c.travel+=travel;
    if((lob || kind==="wave" || kind==="guide") && travel>.001){
      c.pitch=Math.atan2(dy,Math.hypot(dx,dz));
      c.yaw=kind==="guide"?x.yaw:Math.atan2(-dx,-dz);
    }else if(!isTrain && !lob && kind!=="wave")c.yaw=x.yaw;
    const first=c.age===0;
    c.age=Math.max(c.age+dt,(performance.now()-born)*.001,(lob || kind==="seeker")?x.len:0);
    if(lob && x.still && !stuck && tune?.stick){stuck=true;c.life=c.age+tune.stick;}
    if(c.life>0)c.warn=T.MathUtils.smoothstep(c.age,c.life-Math.min(.9,c.life*.43),c.life-.04);
    const pulse=c.warn*c.beat;
    if(first && !lob && kind!=="lance")V.pulse(p,A,ground?x.r:.48,.26,true);
    w.begin(p,c.yaw);
    surface?.tick(c.age,c.warn,x.still);
    if(ground || kind==="ward" || (kind==="trap" && tune?.trip && !foe)){
      V.ground.ring(p,x.r,edge,ground ? .98:.54,.09+.065*pulse);
    }
    if(kind==="mark")V.ground.ring(p,x.r*(1-c.phase),G,.74,.071);
    if(wall)barrier(c);
    if(kind==="wave"){
      V.shell(p,x.r,edge,.48+.16*pulse);
      w.push(0,0,0,c.pitch);
    }
    if(kind==="smokeseed"){
      c.halo(0,0,0,.27+.17*pulse,edge);
      V.shell(p,.45-.24*c.phase,edge,.63);
    }
    if(kind==="trap" && tune?.fuse && ability)V.ground.ring(p,ability.radius,edge,.98,.15);
    if(kind==="beacon" || kind==="basket")V.ground.ring(p,x.r,edge,.76+.22*pulse);
    if(kind==="pulser"){
      if(pulse>.01)c.halo(0,.27,0,.37,edge,pulse*.8);
      V.shell(p,.16+.28*((c.age/(tune?.every||1))%1),edge,.87);
      c.halo(0,.14,0,.42);
    }
    if(lob || kind==="wisp"){
      if(travel>.001)M.trail(c.last,p,edge,.053,.13);
      S.halo(p,.24+.15*pulse,c.eye,.49);
      if(lob && !x.still && !tune?.home && !tune?.wait && !tune?.stick && !tune?.curve)w.push(0,0,0,c.age*6,0,c.age*2.8);
    }else if(kind==="seeker" || kind==="guide" || kind==="trap" || kind==="turret" || kind==="ward" || kind==="beacon"){
      const airborne=(kind==="guide" && !tune?.ground) || tune?.fly;
      const y=airborne ? -.14:.034;
      if(airborne){
        w.push(0,y,0,half);
        c.arc(0,0,0,.2,t*4,3.7,edge,.028,.72,10);
        w.pop();
      }else if(kind!=="beacon"){
        const armed=!tune?.arm || c.age>=tune.arm;
        w.hoop(edge,0,y,0,kind==="trap" ? .164:.207,half,0,0,armed?c.lit:.43);
      }
      if(pulse>.02)c.halo(0,y+.14,0,.46,edge,pulse*.67);
    }
    if(kind==="basket")basket(c);
    else if(design?.draw)design.draw(c);
    else if(!wall && kind!=="zone"){
      w.chip(A,0,.1,0,.12,.18,.12,0,t,0,c.lit);
      w.hoop(edge,0,.1,0,.17,t,t*.7);
      c.halo(0,.13,0,.31);
    }
    c.last.copy(p);
  },dispose(){
    surface?.release();
    if(isTrain){
      trains.delete(c);
      if(c.lead)for(const next of trains){
        if(next.V===V && next.e.by===e.by && next.index>c.index){next.lead=true;break;}
      }
    }
    if(!c.age)return;
    if(ground || wall || kind==="beacon" || kind==="basket" || kind==="ward"){
      if(!wall)V.pulse(p,A,e.r,.29,true,true);
      for(let i=0;i<12;i++){
        const u=i*Math.PI/6,d=wall?(i/11-.5)*e.len:0;
        M.add("spark",i%2?A:G,p.x+(wall?Math.cos(e.yaw)*d:e.r*Math.cos(u)),p.y+.13,p.z+(wall?-Math.sin(e.yaw)*d:e.r*Math.sin(u)),0,.9,0,.31,.028);
      }
    }else M.burst("spark",c.colors,p,6,1.8,.21,.02);
  }};
}

export function crewBoom(b:{kind:string;x:number;y:number;z:number;r:number;name?:string},M:Motes,V:Waves){
  const of=b.name?madeBy(b.name):undefined;
  if(!of && originalBoom.has(b.kind))return false;
  strike(b,M,V,of?.kit.look,b.name?designs.get(b.name):undefined);
  audio.kit(b.kind,b);
  return true;
}
