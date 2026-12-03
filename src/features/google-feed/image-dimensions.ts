/** Parse only bounded image headers; never trust user-supplied dimensions. */
export function imageDimensions(bytes:Uint8Array):{width:number;height:number}|null{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),str=(o:number,n:number)=>String.fromCharCode(...bytes.subarray(o,o+n));
 try{
  if(bytes.length>=24&&str(1,3)==="PNG"&&str(12,4)==="IHDR")return {width:view.getUint32(16),height:view.getUint32(20)};
  if(bytes.length>=30&&str(0,4)==="RIFF"&&str(8,4)==="WEBP"){
   const kind=str(12,4);
   if(kind==="VP8X")return {width:1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16),height:1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16)};
   if(kind==="VP8 "&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a)return {width:view.getUint16(26,true)&0x3fff,height:view.getUint16(28,true)&0x3fff};
   if(kind==="VP8L"&&bytes[20]===0x2f){const bits=view.getUint32(21,true);return {width:1+(bits&0x3fff),height:1+((bits>>>14)&0x3fff)};}
  }
  if(bytes[0]===0xff&&bytes[1]===0xd8){
   let offset=2;while(offset+9<bytes.length){if(bytes[offset++]!==0xff)return null;while(bytes[offset]===0xff)offset++;
    const marker=bytes[offset++];if(marker===0xda||marker===0xd9)return null;
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))return {width:view.getUint16(offset+5),height:view.getUint16(offset+3)};
    const length=view.getUint16(offset);if(length<2)return null;offset+=length;
   }
  }
 }catch{/* incomplete header */}
 return null;
}
