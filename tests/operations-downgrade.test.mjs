import {test} from "node:test";
import assert from "node:assert/strict";
import {permittedPhotoEdit} from "../src/features/commerce/photo-capacity.ts";
test("reducing paid photo capacity preserves existing content and metadata edits",()=>{
 assert.equal(permittedPhotoEdit(9,9,5,true),true);
 assert.equal(permittedPhotoEdit(8,9,5,true),true);
 assert.equal(permittedPhotoEdit(5,9,5,true),true);
 assert.equal(permittedPhotoEdit(10,9,5,true),false);
});
test("a new or duplicated product cannot inherit grandfathered over-capacity",()=>{
 assert.equal(permittedPhotoEdit(9,9,5,false),false);
 assert.equal(permittedPhotoEdit(5,0,5,false),true);
 assert.equal(permittedPhotoEdit(6,0,5,false),false);
 assert.equal(permittedPhotoEdit(-1,0,5,false),false);
 assert.equal(permittedPhotoEdit(1,0,0,false),false);
});
