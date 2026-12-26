import { MAP } from "../../../shared/src/world.js";

// The same inclusive rectangles, ramps and last-match priority as
// heightAt. Index only the local candidates for dense decals (two
// vertices per sample, up to nine marked positions per train).
const cell=4,areas=MAP.areas;
const east=Math.floor(Math.min(...areas.map(a=>a.rect[0]))/cell);
const north=Math.floor(Math.min(...areas.map(a=>a.rect[1]))/cell);
const width=1+Math.floor(Math.max(...areas.map(a=>a.rect[2]))/cell)-east;
const height=1+Math.floor(Math.max(...areas.map(a=>a.rect[3]))/cell)-north;
const bins=Array.from({length:width*height},()=>[] as typeof areas);
for(const a of areas){
  const [x0,y0,x1,y1]=a.rect;
  for(let y=Math.floor(y0/cell);y<=Math.floor(y1/cell);y++)
    for(let x=Math.floor(x0/cell);x<=Math.floor(x1/cell);x++)
      bins[(y-north)*width+x-east].push(a);
}
export function floorAt(e:number,n:number){
  const x=Math.floor(e/cell)-east,y=Math.floor(n/cell)-north;
  if(x<0 || y<0 || x>=width || y>=height)return null;
  const list=bins[y*width+x];
  for(let i=list.length-1;i>=0;i--){
    const a=list[i],r=a.rect,s=a.z;
    if(e<r[0] || n<r[1] || e>r[2] || n>r[3])continue;
    if(typeof s==="number")return s;
    const k=s[0]==="e"?(e-r[0])/(r[2]-r[0]):(n-r[1])/(r[3]-r[1]);
    const low=Number(s[1]),high=Number(s[2]);
    return low+(high-low)*k;
  }
  return null;
}
