/** A set is one actual colorway, never a synthetic rotation of another color. */
export type RailViewSet = {front:string;back:string;side?:string;hanger:boolean};

export function viewPaths(view:RailViewSet):string[]{
 return [view.front,view.back,...(view.side?[view.side]:[])];
}

/** Only existing gallery photos may be marked as views. No new media storage. */
export function validRailViews(value:unknown,photos:readonly string[]):value is RailViewSet[]{
 if(!Array.isArray(value)||value.length>50)return false;
 const available=new Set(photos),used=new Set<string>();
 for(const view of value){
  if(!view||typeof view!=="object"||Array.isArray(view))return false;
  if(Object.keys(view).some(k=>!["front","back","side","hanger"].includes(k)))return false;
  if(typeof view.front!=="string"||typeof view.back!=="string"||typeof view.hanger!=="boolean")return false;
  if(view.side!==undefined&&(typeof view.side!=="string"||!view.side))return false;
  for(const url of viewPaths(view)){
   if(!url||!available.has(url)||used.has(url))return false;
   used.add(url);
  }
 }
 return true;
}

/** The input and output refer to the exact same objects, before and after R2 promotion. */
export function resolveRailViews(views:readonly RailViewSet[],urls:ReadonlyMap<string,string>):RailViewSet[]{
 const resolve=(path:string)=>{
  const url=urls.get(path);
  if(!url)throw Error("Foto da arara não foi enviada. Tente importar novamente.");
  return url;
 };
 return views.map(v=>({front:resolve(v.front),back:resolve(v.back),...(v.side?{side:resolve(v.side)}:{}),hanger:v.hanger}));
}

/** A photo removed by an old editor must never survive as an exposed angle. */
export function availableRailViews(views:readonly RailViewSet[]|undefined,photos:readonly string[]):RailViewSet[]{
 const available=new Set(photos);
 return (Array.isArray(views)?views:[]).flatMap(view=>{
  if(!view||typeof view.front!=="string"||typeof view.back!=="string"||view.front===view.back||
   !available.has(view.front)||!available.has(view.back)||typeof view.hanger!=="boolean")return [];
  return [{front:view.front,back:view.back,hanger:view.hanger,
   ...(view.side&&view.side!==view.front&&view.side!==view.back&&available.has(view.side)?{side:view.side}:{})}];
 });
}

/** Prepared colorways must use their own front photo for every size. */
export function validRailColorways(views:readonly RailViewSet[],variants:readonly {photo?:string|null;attributes?:Record<string,string>|null}[]):boolean{
 if(!views.length)return true;
 const colorOf=(v:typeof variants[number])=>Object.entries(v.attributes??{}).find(([k])=>["cor","color","colour"].includes(k.trim().toLowerCase()))?.[1]?.trim().toLowerCase()??"";
 const colors=new Set(variants.map(colorOf).filter(Boolean));
 if(views.length===1&&colors.size<=1)return true;
 if(colors.size!==views.length)return false;
 const fronts=new Set(views.map(v=>v.front)),colorMap=new Map<string,string>(),frontMap=new Map<string,string>();
 for(const variant of variants){
  const color=colorOf(variant),photo=variant.photo;
  if(!color||!photo||!fronts.has(photo))return false;
  if((colorMap.has(color)&&colorMap.get(color)!==photo)||(frontMap.has(photo)&&frontMap.get(photo)!==color))return false;
  colorMap.set(color,photo);frontMap.set(photo,color);
 }
 return colorMap.size===views.length;
}
