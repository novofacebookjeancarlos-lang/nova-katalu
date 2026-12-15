import test from "node:test";
import assert from "node:assert/strict";
import {createBagDialogController} from "../src/features/storefront/shared/bag-dialog-controller.ts";
const element=()=>({open:false,shows:0,closes:0,showModal(){assert.equal(this.open,false);this.open=true;this.shows++;},close(){assert.equal(this.open,true);this.open=false;this.closes++;}});
test("open requested before lazy dialog attaches is consumed on commit",()=>{
 const controller=createBagDialogController();const el=element();
 controller.open();controller.open();controller.attach(el);
 assert.equal(el.open,true);assert.equal(el.shows,1);
 controller.open();assert.equal(el.shows,1);
});
test("closing before the lazy view arrives cancels the intent",()=>{
 const controller=createBagDialogController();const el=element();
 controller.open();controller.close();controller.attach(el);
 assert.equal(el.open,false);assert.equal(el.shows,0);
});
test("native Escape clears the intent and reopening remains possible",()=>{
 const controller=createBagDialogController();const el=element();
 controller.attach(el);controller.open();el.close();controller.didClose(el);controller.attach(null);
 const replacement=element();controller.attach(replacement);assert.equal(replacement.open,false);
 controller.open();assert.equal(replacement.open,true);
});
test("remount preserves open intent and ignores stale close events",()=>{
 const controller=createBagDialogController();const old=element();const next=element();
 controller.attach(old);controller.open();controller.attach(null);controller.attach(next);
 old.close();controller.didClose(old);assert.equal(next.open,true);
 controller.close();controller.open();controller.didClose(next);
 controller.attach(null);const last=element();controller.attach(last);assert.equal(last.open,true);
});
test("closing an attached dialog prevents reopening after layout replacement",()=>{
 const controller=createBagDialogController();const el=element();
 controller.attach(el);controller.open();controller.close();controller.attach(null);
 const next=element();controller.attach(next);assert.equal(next.open,false);
});
