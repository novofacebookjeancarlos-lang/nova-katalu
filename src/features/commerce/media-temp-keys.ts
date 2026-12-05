/** Strict temporary-key policy; never accepts a final R2 media object. */
export const mediaUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const parts=/^vitrina-import\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(jpg|png|webp|avif)$/i;
export function importTempKey(shop:string,operation:string,id:string,extension:string):string{
 if(!mediaUuid.test(shop)||!mediaUuid.test(operation)||!mediaUuid.test(id)||
  !["jpg","png","webp","avif"].includes(extension))throw Error("MEDIA_TEMP_KEY_INVALID");
 return `vitrina-import/${shop.toLowerCase()}/${operation.toLowerCase()}/${id.toLowerCase()}.${extension}`;
}
export function parseImportTempKey(value:string){
 const match=parts.exec(value);
 if(!match)return null;
 return {shop:match[1].toLowerCase(),operation:match[2].toLowerCase(),
   id:match[3].toLowerCase(),extension:match[4].toLowerCase(),
   finalKey:`vitrina-media/${match[1].toLowerCase()}/product/${match[3].toLowerCase()}.${match[4].toLowerCase()}`};
}
