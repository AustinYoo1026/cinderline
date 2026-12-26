import * as T from "three";
import { floorAt } from "./terrain.js";
import type { EntityView } from "../../../shared/src/protocol.js";

export const enum Finish { Plain, Coal, Tar, Water, Acid, Hazard, Rug, Brocade, Syrup, Nails, Clock, Crater, Glass, Brick, Gate }
const vertexShader = `
varying vec2 st;
varying float depth;
void main(){
  st=uv;
  vec4 eye=modelViewMatrix*vec4(position,1.);
  depth=-eye.z;
  gl_Position=projectionMatrix*eye;
}`;
const fragmentShader = `
varying vec2 st;
varying float depth;
uniform float age, warn, mode;
uniform vec3 base, trim, edge;
uniform vec2 span;
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p), u=fract(p);
  u=u*u*(3.-2.*u);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
}
float stripe(float d,float w){return 1.-smoothstep(w,w+max(.002,fwidth(d)),abs(d));}
void main(){
  vec2 p=(st-.5)*span;
  vec3 color=base;
  float alpha=.48;
  float beat=warn*(.5+.5*cos(18.*age));
  if(mode>=12.){
    vec2 d=(.5-abs(st-.5))*span;
    float rim=min(d.x,d.y), seam=stripe(rim-.048,.012);
    if(mode==12.){
      float streak=fract(p.x*.43-p.y*.24+age*.08);
      float glint=stripe(streak-.5,.028)+stripe(streak-.57,.005);
      color=mix(base,trim,.58+.3*st.y)+vec3(.43,.62,.67)*glint;
      alpha=.105+.105*glint+.21*exp(-rim*8.);
    }else if(mode==13.){
      vec2 brick=st*vec2(max(1.,floor(span.x/.76+.5)),7.);
      brick.x+=.5*mod(floor(brick.y),2.);
      vec2 f=fract(brick)-.5;
      float bevel=max(abs(f.x),abs(f.y));
      float pore=noise(p*26.);
      color=mix(base,trim,.14+.28*hash(floor(brick))+.12*pore);
      color*=.86+.23*f.y+.19*stripe(bevel-.431,.016);
      float joint=smoothstep(.433,.48,bevel+.018*pore);
      color=mix(color,base*.16,joint);
      float cross=max(stripe(p.x,.079)*stripe(p.y,.28),stripe(p.x,.28)*stripe(p.y,.079));
      color=mix(color,trim*1.8,cross);
      alpha=.34+.18*joint+.18*cross;
    }else{
      float bars=abs(fract(p.x*3.)-.5);
      float forge=stripe(bars,.145);
      float rivet=stripe(abs(p.y)-.75,.075);
      color=mix(base,trim,.5*forge+.32*rivet);
      alpha=.07+.32*forge+.17*rivet;
    }
    color=mix(color,edge*(1.2+beat),seam);
    alpha+=.45*seam;
    color+=trim*stripe(st.y-min(age*3.,1.2),.022);
  }else{
    vec2 u=st*2.-1.;
    float r=length(u);
    if(r>1.)discard;
    float dist=length(p), t=age;
    float n=noise(p*2.4), grit=noise(p*11.);
    float front=smoothstep(-.06,.12,t*5.-r);
    float band=stripe(r-.923,.008);
    if(mode==1. || mode==2. || mode==10.){
      float tar=float(mode==2.);
      float flicker=noise(p*3.+vec2(.3,t*1.6));
      float heat=smoothstep(.52,.79,.4*n+.2*grit+.4*flicker);
      float vein=stripe(n+.12*grit-.57,.009+.016*tar);
      color=mix(vec3(.022,.009,.012),base*.44,grit);
      color+=trim*(heat*1.55+vein*(.21+flicker))*(1.-.8*smoothstep(.7,1.,r));
      if(mode==10.)color=mix(base,trim,step(.86,fract(dist*2.-t))*.65);
      alpha=.78-.28*smoothstep(.76,1.,r)+.1*heat;
    }else if(mode==3. || mode==4. || mode==8.){
      float water=float(mode==3.), acid=float(mode==4.);
      vec2 flow=p+vec2(.18*t,-.32*t)*(1.+water);
      float swell=noise(flow*1.4+vec2(n,-n));
      float curl=noise(3.*p+swell*2.+vec2(-t*.7,t*.38));
      float wake=sin(dist*(7.+4.*water)+swell*5.+t*(2.+water*2.));
      float foam=smoothstep(.62,.86,curl*.6+swell*.26+wake*.14+.19*smoothstep(.72,1.,r));
      color=mix(base,trim,.28+.5*swell+.17*wake);
      color+=mix(vec3(.68,1.,.94),vec3(1.,.8,.52),acid)*(foam+stripe(wake-.93,.012)*.22)*(1.-acid*.65);
      if(acid>.5){
        vec2 cell=p*2.+.08*sin(t+p.yx);
        float phase=fract(t*.74+hash(floor(cell)));
        float bubble=stripe(length(fract(cell)-.5)-phase*.32,.026)*(1.-phase);
        color+=vec3(1.,.66,.26)*(bubble+foam);
      }
      alpha=.52+.25*foam;
    }else if(mode==6. || mode==7.){
      vec2 tile=abs(fract(p*(mode==6.?1.35:2.4))-.5);
      float motif=stripe(tile.x+tile.y-.32,.029);
      color=mix(base,trim,.17*grit+.62*motif+band*.38);
      color*=.91+.09*cos(p.y*112.);
      alpha=.68;
    }else{
      float hatch=stripe(fract((p.x+abs(p.y))*1.3-t*.94)-.5,.14);
      if(mode==11.)hatch=stripe(fract(dist*2.+n*.36+t)-.5,.031);
      color=mix(base,trim,.17+.54*hatch);
      alpha=.26+.24*hatch;
    }
    color+=edge*(band*(.4+beat)+stripe(r-t*4.,.025));
    alpha*=front*(1.-smoothstep(.945,1.,r));
  }
  gl_FragColor=vec4(color,alpha*smoothstep(.28,.82,depth));
  #include <colorspace_fragment>
}`;

// Lease once on placement. Terrain samples stay valid until the server
// removes the entity. All finishes use one program, including short walls.
class Surface {
  free = true;
  private u = {
    mode:{value:0},age:{value:0},warn:{value:0},span:{value:new T.Vector2()},
    base:{value:new T.Color()},trim:{value:new T.Color()},edge:{value:new T.Color()},
  };
  private material = new T.ShaderMaterial({uniforms:this.u,vertexShader,fragmentShader,transparent:true,depthWrite:false});
  mesh = new T.Mesh(this.wall ? new T.BoxGeometry() : new T.PlaneGeometry(1,1,24,24).rotateX(-Math.PI/2),this.material);
  constructor(scene:T.Scene,readonly wall:boolean){
    this.mesh.visible=false;
    scene.add(this.mesh);
  }
  fit(e:EntityView,mode:Finish,P:string,A:string,edge:string){
    this.free=false;
    const m=this.mesh;
    this.u.mode.value=mode;
    this.u.base.value.set(P); this.u.trim.value.set(A); this.u.edge.value.set(edge);
    m.position.set(e.x,e.y,e.z);
    if(this.wall){
      m.rotation.y=e.yaw;
      this.u.span.value.set(e.len,e.h);
      m.position.y+=e.h*.5;
      m.scale.set(e.len,e.h,mode===Finish.Glass ? .054:.30);
    } else {
      const d=2*e.r, xyz=m.geometry.attributes.position;
      this.u.span.value.set(d,d);
      m.scale.set(d,1,d);
      const base=floorAt(e.x,-e.z)??e.y;
      for(let i=0;i<xyz.count;i++){
        const y=floorAt(e.x+d*xyz.getX(i),-e.z-d*xyz.getZ(i))??base;
        xyz.setY(i,Math.abs(base-e.y)>.2 || Math.abs(y-base)>1.5 ? .016 : y-e.y+.031);
      }
      xyz.needsUpdate=true;
      m.geometry.computeBoundingSphere();
    }
    this.tick(0,0,e.still);
  }
  tick(age:number,warn:number,on:boolean){
    this.mesh.visible=on;
    this.u.age.value=age;
    this.u.warn.value=warn;
  }
  release(){this.free=true;this.mesh.visible=false;}
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.material.dispose();}
}
export class Surfaces {
  private list:Surface[]=[];
  constructor(private scene:T.Scene){}
  take(e:EntityView,mode:Finish,P:string,A:string,edge:string){
    const wall=e.kind==="wall";
    let item=this.list.find(s=>s.free && s.wall===wall);
    if(!item)this.list.push(item=new Surface(this.scene,wall));
    item.fit(e,mode,P,A,edge);
    return item;
  }
  dispose(){for(const s of this.list)s.dispose();}
}
