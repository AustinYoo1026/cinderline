import type { Kit } from "../../../shared/src/agents.js";
import type { Design } from "./crew-art.js";
import type { Motes, Point } from "./particles.js";
import type { Waves } from "./waves.js";
import { tau } from "./workshop.js";

// Bursts use the same bounded particle slots as the original five. A
// short-lived line can draw a stamped motif without a mesh or timeout.
export function strike(b:Point & {kind:string;r:number},M:Motes,V:Waves,look?:Kit["look"],design?:Design){
  const A=look?.accent??"#8ae8ff",G=look?.glow??"#ffffff",P=look?.primary??"#2c4d65";
  const flavor=design?.accent, n=design?.figure??7;
  const {kind,x,y,z}=b, r=Math.min(40,Math.max(.25,b.r));
  const inward=kind==="pull" || kind==="arrive";
  const flat=kind==="open" || kind==="leave" || kind==="arrive" || kind==="tick";
  const high=y+(kind==="leave" || kind==="arrive" ? .82:0);
  V.pulse(b,A,r,kind==="tick" ? .82:.42,flat,inward);
  if(kind==="tick")return;
  if(kind==="flash")M.burst("glow",[G,"#ffffff"],b,4,1.7,.18,.42);
  if(kind==="broke")M.burst("shard",[P,A],b,14,3,.48,.055,{pull:9,rise:1.7});
  const count=kind==="flash"?22:flat?12:18;
  switch(flavor){
    case "foam":case "lime":case "mend":
      M.burst("glow",[G,A],b,9,1.9,.41,.108,{rise:1.1});
      M.burst("spark",[G,A],b,count,3.7,.55,.029,{pull:10,rise:2});break;
    case "fire":case "blast":case "gravel":case "train":
      M.burst("dust",[P,"#754741"],b,10,3.1,.5,.31);
      M.burst("spark",[A,G],b,count+8,6.8,.51,.037,{pull:8,rise:2});
      if(!flat)M.burst("shard",[P,A],b,8,4,.52,.066,{pull:12,rise:2});
      break;
    case "leaf":case "fur":case "dream":
      M.burst("feather",[A,G,P],b,count,2.8,.63,.082,{rise:1});
      if(flavor==="dream")V.pulse(b,G,r*.76,.63,false,true);
      break;
    case "stars":case "glass":case "confetti":case "seal":case "gear":case "iron":
      M.burst("shard",[A,G,P],b,count,inward?-r*2:4.4,.47,.051,{r:inward?r:0,rise:inward?0:1.2,pull:inward?0:6});
      break;
    case "music":case "sonar":case "rope":
      V.pulse(b,G,r,.64,flat); V.pulse(b,A,r,.29,flat);
      M.burst("spark",[A,G],b,count,4,.36,.03); break;
    default:M.burst("spark",[A,G],b,count,flat?2.4:6,.38,.033,{rise:1});
  }
  // Distinct short-lived signatures for casts which have no persistent
  // entity of their own. Trails store both endpoints in the mote pool.
  if(kind==="open" && flavor==="mend"){
    for(let i=0;i<n;i++){
      const a=i*tau/n,dx=Math.sin(a),dz=Math.cos(a);
      const X=x+dx*.63,Z=z+dz*.63,Y=y+.19+(i%2)*.27;
      M.add("trail",G,X,Y-.14,Z,0,0,0,.47,.064).end.set(X,Y+.14,Z);
      M.add("trail",G,X-dz*.136,Y,Z+dx*.136,0,0,0,.47,.064).end.set(X+dz*.136,Y,Z-dx*.136);
      M.add("glow",A,X,Y,Z,0,.61,0,.51,.18);
    }
    return;
  }
  if(kind==="open" && flavor==="music"){
    for(let s=-1;s<=1;s+=2){
      let X=x,Y=y;
      for(let j=0;j<=18;j++){
        const u=j/18,angle=tau*u;
        const nx=x+s*.69*(1-Math.cos(angle)),ny=y+.66+Math.sin(angle)*.34;
        if(j)M.add("trail",s<0?A:G,X,Y,z,0,0,0,.36,.041).end.set(nx,ny,z);
        X=nx;Y=ny;
      }
    }
    return;
  }
  if(design?.castMesh && kind==="burst"){
    for(let i=0;i<n;i++){
      const a=tau*i/n,X=x+Math.cos(a)*r,Z=z+Math.sin(a)*r;
      M.add("trail",G,X,y,Z,0,0,0,.31,.04).end.set(x+Math.cos(a+2.1)*r,y,z+Math.sin(a+2.1)*r);
      M.add("glow",A,X,y,Z,0,.4,0,.4,.16);
    }
  }
  if(kind==="open" && flavor==="key"){
    for(let i=0;i<2;i++){
      const s=i?1:-1;
      for(let j=0;j<12;j++){
        const a=j*tau/12,u=a+tau/12;
        M.add("trail",G,x+s*.54+.19*Math.cos(a),y+.84+.19*Math.sin(a),z,0,0,0,.43,.042)
          .end.set(x+s*.54+.19*Math.cos(u),y+.84+.19*Math.sin(u),z);
      }
      M.add("trail",A,x+s*.54,y+.66,z,0,0,0,.43,.059).end.set(x+s*.54,y+.14,z);
      for(let j=0;j<2;j++)M.add("trail",A,x+s*.54,y+.16+j*.11,z,0,0,0,.43,.043).end.set(x+s*.67,y+.16+j*.11,z);
    }
  }
  // Vertical slivers, radial spokes, seal polygons, cable lattices.
  const radius=Math.min(r,1.45),sign=inward?-1:1;
  for(let i=0;i<n;i++){
    const a=i*tau/n,dx=Math.cos(a),dz=Math.sin(a),u=a+tau/n;
    let X=x+radius*dx,Z=z+radius*dz,Y=high+.12;
    let endX=X,endZ=Z,endY=Y+.45;
    switch(flavor){
      case "glass":case "seal":case "law":case "key":case "rope":case "gear":
        endX=x+radius*Math.cos(u);endZ=z+radius*Math.sin(u);
        endY=Y+(i%2 ? .24:0);break;
      case "arc":
        endX=x+radius*.43*Math.cos(u);endZ=z+radius*.43*Math.sin(u);
        endY=Y+.26;break;
      case "gold":case "mend":case "confetti":case "iron":
        endY=Y+.33+.82*(i%3)/2;break;
      default:endX=x+.16*dx;endZ=z+.16*dz;endY=Y+.14;
    }
    M.add("trail",i%2?A:G,X,Y,Z,0,0,0,.21,.041).end.set(endX,endY,endZ);
    M.add("spark",G,X,Y,Z,dx*sign,1.3,dz*sign,.34,.026);
  }
}
