import type { Art } from "./crew-art.js";
import { brass, half, iron, ivory, tau } from "./workshop.js";

export function barrier(c:Art){
  const {w,e:{len:L,h:H,r:mode,still},edge,lit}=c;
  if(L<=0 || H<=0)return;
  const l=L*.5;
  w.rod(edge,.022,-l,.025,0,l,.025,0,lit);
  if(!still)return;
  w.rod(edge,.017,-l,H-.017,0,l,H-.017,0,lit);
  for(let s=-1;s<=1;s+=2){
    const x=s*Math.max(0,l-.057);
    w.box(mode===1?iron:c.P,x,H/2,0,Math.min(.066,L),H,.103);
    w.rod(edge,Math.min(.012,l),x,0,0,x,H,0,lit);
    for(let j=0;j<3;j++)w.drum(brass,x,.09+j*(H-.18)/2,0,Math.min(.057,l),.058);
  }
}
export function glazing(c:Art){
  const {w,e:{len:L,h:H,still},phase,A,G}=c;
  if(!still || L<.2)return;
  w.box(c.P,0,H-.045,0,L,.07,.09);
  for(let i=-1;i<=1;i+=2){
    const x=i*Math.min(L*.46,L*.5-.053);
    w.drum(brass,x,H*.14,0,.053,.11,half);
    w.drum(G,x,H*.14,0,.031,.115,half,0,1.8);
  }
  // No HP in EntityView. Hairline stress propagates from a fixing
  // with age, independent of the server's eventual break event.
  const k=Math.min(1,phase*1.4);
  for(let i=0;i<8;i++){
    const a=i*tau/8+.26, dx=Math.cos(a)*L*.13*k,dy=Math.sin(a)*H*.15*k;
    const x=L*.24,y=H*.65,X=x+dx*.47,Y=y+dy*.61;
    w.rod(G,.006,x,y,0,X,Y,0,1.7);
    w.rod(A,.004,X,Y,0,x+dx,y+dy,0);
    if(i%2)w.rod(G,.004,X,Y,0,X-dy*.24,Y+dx*.19,0);
  }
}
export function dragNet(c:Art){
  const {w,e:{len:L,h:H,still},t,A,P}=c;
  if(!still || L<.08)return;
  const n=Math.max(2,Math.round(L/.28)),rows=10;
  // Alternating knots give a bias-cut diamond. The selvedge stays
  // fixed at the server extents while the belly bows in the breeze.
  for(let j=0;j<=rows;j++){
    const v=j/rows;
    for(let i=0;i<=n;i++){
      const u=(i+(j%2)*.5)/n;
      if(u>1)break;
      const x=(u-.5)*L,bow=4*u*(1-u);
      const y=v*(H-.24*bow),z=bow*Math.sin(v*3.14)*(.09+.045*Math.sin(t*3+x));
      if(j===rows || j===0){
        const next=(i+1)/n;
        if(i<n)w.rod(P,.019,x,y,z,(next-.5)*L,v*(H-.96*next*(1-next)),0);
        if(j && i>0 && i<n && !(i%2) && L>.4) {
          w.egg(A,x,y-.067,0,.108,.063,.063);
          w.drum(ivory,x,y-.067,0,.066,.049,0,half);
        }
      }
      if(!j)continue;
      for(let s=-1;s<=1;s+=2){
        const U=u+s*.5/n,V=(j-1)/rows,B=4*U*(1-U),X=(U-.5)*L;
        if(U<0 || U>1)continue;
        w.rod(s>0?"#cbaf79":"#799b95",.007,x,y,z,X,V*(H-.24*B),B*Math.sin(V*3.14)*(.09+.045*Math.sin(t*3+X)));
      }
    }
  }
}
