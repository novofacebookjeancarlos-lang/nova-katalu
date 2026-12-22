// Gesture thresholds adapted from STILLFORM product-rail-gallery (MIT).
// See THIRD-PARTY-NOTICE.md in this directory.
export function railStep(dx:number,velocity:number){
 return Math.abs(dx)>40||Math.abs(velocity)>0.45?(dx<0?1:-1):0;
}
export function railImpulse(velocity:number){return Math.max(-30,Math.min(30,-velocity*22));}

/** Adapted damped pendulum from STILLFORM: bounded frame integration eased by Motion. */
export function swingFrames(velocity:number){
 let swing=0,vswing=railImpulse(velocity);
 const frames=[0],dt=1/60;
 for(let i=0;i<90;i++){
  const sa=-24*swing-2.1*vswing;
  vswing+=sa*dt;
  swing=Math.max(-12,Math.min(12,swing+vswing*dt));
  frames.push(swing);
 }
 frames.push(0);
 return frames;
}
