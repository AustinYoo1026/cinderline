import * as T from "three";
import type { EntityView } from "../../../shared/src/protocol.js";
import type { Motes } from "./particles.js";
import type { Waves } from "./waves.js";
import { floorAt } from "./terrain.js";
import type { Finish } from "./surfaces.js";
import { tau } from "./workshop.js";

export type Accent = "glass"|"fire"|"blast"|"seal"|"sun"|"confetti"|"stars"|"gravel"|"foam"|"music"|"lime"|"dream"|"fur"|"arc"|"leaf"|"sonar"|"train"|"gold"|"key"|"rope"|"gear"|"mend"|"law"|"iron";
export interface Design {
  draw?:(c:Art)=>void;
  zone?:Finish;
  wall?:Finish;
  accent:Accent;
  // Number of spokes or sides in the burst.
  figure?:number;
  castMesh?:boolean;
}
export type Catalogue = Record<string,Design>;
export const point=new T.Vector3();
export class Art {
  readonly w=this.V.shop;
  readonly S=this.M.strokes;
  readonly p=new T.Vector3(this.e.x,this.e.y,this.e.z);
  readonly last=this.p.clone();
  // Reserve the warm danger stroke even on naturally red kits.
  readonly edge=this.foe?"#ff502d":(parseInt(this.A.slice(1,3),16)>220?"#b1f5eb":this.A);
  readonly eye=this.foe?"#ff502d":this.G;
  readonly colors=[this.A,this.G];
  age=0;
  dt=0;
  t=0;
  warn=0;
  life=0;
  travel=0;
  pitch=0;
  yaw=this.e.yaw;
  index=0;
  lead=true;
  private owed=0;
  constructor(public e:EntityView,readonly M:Motes,readonly V:Waves,readonly P:string,readonly A:string,readonly G:string,readonly foe:boolean){}
  // Zone details share the fitted decal's height on slopes. Props
  // above the floor retain the actual elevation of their placement.
  private readonly floor=floorAt(this.e.x,-this.e.z)??this.e.y;
  elevation(x:number,z:number){
    if(Math.abs(this.floor-this.p.y)>.2)return 0;
    const p=this.w.point(point,x,0,z);
    const h=floorAt(p.x,-p.z)??this.floor;
    return Math.abs(h-this.floor)>1.5 ? 0 : h-this.p.y;
  }
  get kind(){return this.e.kind;}
  get phase(){return this.life>0 ? Math.min(1,this.age/this.life) : 0;}
  get beat(){
    const hurry=this.life>0?Math.max(0,this.age-this.life+Math.min(.9,this.life*.43)):0;
    return .5+.5*Math.sin(this.age*6+hurry*10);
  }
  get lit(){return 1.3+this.beat*(.55+this.warn*2);}
  some(rate:number){
    this.owed=Math.min(6,this.owed+this.dt*rate);
    const n=Math.floor(this.owed);
    this.owed-=n;
    return n;
  }
  halo(x:number,y:number,z:number,r:number,c=this.eye,alpha=.56){
    this.S.halo(this.w.point(point,x,y,z),r,c,alpha);
  }
  // A tapered arc in the local XY plane.
  arc(x:number,y:number,z:number,r:number,start:number,sweep:number,c:string,width:number,opacity=.8,steps=13){
    let X=x+r*Math.cos(start),Y=y+r*Math.sin(start);
    for(let i=1;i<=steps;i++){
      const u=i/steps, a=start+u*sweep, nx=x+r*Math.cos(a),ny=y+r*Math.sin(a);
      this.w.line(this.S,c,width*(.28+.72*u),X,Y,z,nx,ny,z,opacity);
      X=nx;Y=ny;
    }
  }
  sparks(x:number,y:number,z:number,rate:number,speed:number,c=this.G){
    const p=this.w.point(point,x,y,z);
    for(let i=this.some(rate);i>0;i--){
      const a=Math.random()*tau;
      this.M.add("spark",c,p.x,p.y,p.z,Math.cos(a)*speed*.5,speed*(.5+Math.random()),Math.sin(a)*speed*.5,.32,.024,3);
    }
  }
}
