import type {PlanSelection} from "./selection.ts";
/** Old VITE_PERSONALIZED_PLAN_PREVIEW cannot switch on a second price engine. */
export const personalizedPreviewEnabled=false;
export const isIsolatedPlanPreview=(_search:string)=>false;
export const readPreview=():PlanSelection|undefined=>undefined;
export const savePreview=(_selection:PlanSelection)=>false;
