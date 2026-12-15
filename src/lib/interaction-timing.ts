/** Pure timing contract shared by platform and isolated public layout controls.
 * No browser globals, DOM ownership or animation dependency. */
export const interactionTiming = Object.freeze({ fast:100, control:160, menu:200, expand:240, overlay:280, ripple:280, max:400 });
export function boundedRippleDuration(value:string):string {
 const milliseconds=/^\d+(?:\.\d+)?ms$/.test(value)?Number.parseFloat(value):interactionTiming.ripple;
 return Math.min(interactionTiming.max,Math.max(80,milliseconds))+"ms";
}
export function appendRipple<T>(current:readonly T[],next:T):T[]{
 return [...current.slice(-2),next];
}
