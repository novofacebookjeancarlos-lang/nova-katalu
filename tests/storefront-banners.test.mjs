import {test} from "node:test";
import assert from "node:assert/strict";
import {getBanners,bannerPatch,moveBanner,maxBanners} from "../src/features/storefront/config/banners.ts";
test("preserva banner antigo e converte para múltiplos",()=>{
 assert.deepEqual(getBanners({banner:"old"}),["old"]);
 assert.deepEqual(bannerPatch(["old","new"]),{banner:"old",banners:["old","new"]});
 assert.deepEqual(getBanners({banner:"old",banners:[]}),[]);
 assert.equal(bannerPatch([]).banner,undefined);
});
test("ordena, deduplica, limita a quantidade e mantém compatibilidade",()=>{
 assert.deepEqual(moveBanner(["a","b","c"],1,0),["b","a","c"]);
 assert.deepEqual(moveBanner(["a","b"],0,-1),["a","b"]);
 assert.deepEqual(getBanners({banners:["a","a","","b"]}),["a","b"]);
 assert.equal(getBanners({banners:Array.from({length:20},(_,i)=>String(i))}).length,maxBanners);
 assert.equal(bannerPatch(moveBanner(["a","b"],1,0)).banner,"b");
});
