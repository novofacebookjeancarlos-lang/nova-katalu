import {test} from "node:test";
import assert from "node:assert/strict";
import {loadMerchantProducts} from "../src/components/merchant/load-products.ts";

const productCount=653;
const rows=Array.from({length:productCount},(_,i)=>({
 id:`product-${String(i).padStart(4,"0")}`,
 variants:Array.from({length:i<506?7:6},(_,v)=>({id:`variant-${i}-${v}`,stock:1})),
}));

function fakeDb({timeoutAbove=Infinity,failAt=-1,failCode="PGRST000"}={}){
 const ranges=[];
 return {
  ranges,
  db:{
   from(table){
    assert.equal(table,"products");
    return {
     select(columns){
      assert.match(columns,/variants\(id,label,stock/);
      return {
       eq(field,value){
        assert.equal(field,"store_id");
        assert.equal(value,"wt-store");
        return {
         order(field){
          assert.equal(field,"id");
          return {
           async range(first,last){
            ranges.push([first,last]);
            if(last-first+1>timeoutAbove){
             return {data:null,error:{code:"57014",message:"canceling statement due to statement timeout"}};
            }
            if(first===failAt)return {data:null,error:{code:failCode,message:"query failed"}};
            return {data:rows.slice(first,last+1),error:null};
           },
          };
         },
        };
       },
      };
     },
    };
   },
  },
 };
}

test("653 products and 4,424 variations load completely without a 500-product query",async()=>{
 const {db,ranges}=fakeDb();
 const result=await loadMerchantProducts(db,"wt-store");
 assert.equal(result.error,null);
 assert.equal(result.data?.length,653);
 assert.equal(result.data?.reduce((sum,p)=>sum+p.variants.length,0),4424);
 assert.equal(new Set(result.data.map(p=>p.id)).size,653);
 assert.ok(ranges.every(([first,last])=>last-first+1<=100));
 assert.deepEqual(ranges[0],[0,99]);
 assert.deepEqual(ranges.at(-1),[600,699]);
});

test("timeout halves only the failed window, keeping all previous batches and their ordering",async()=>{
 const {db,ranges}=fakeDb({timeoutAbove:50});
 const result=await loadMerchantProducts(db,"wt-store");
 assert.equal(result.error,null);
 assert.equal(result.data.length,653);
 assert.equal(new Set(result.data.map(p=>p.id)).size,653);
 assert.deepEqual(ranges.slice(0,3),[[0,99],[0,49],[50,99]]);
 assert.ok(ranges.slice(1).every(([start,end])=>end-start<50));
});

test("persistent timeout at 25 products returns error, never a partial catalog",async()=>{
 const {db,ranges}=fakeDb({timeoutAbove:24});
 const result=await loadMerchantProducts(db,"wt-store");
 assert.equal(result.data,null);
 assert.equal(result.error.code,"57014");
 assert.deepEqual(ranges,[[0,99],[0,49],[0,24]]);
});

test("other query errors abort without exposing a partial product list",async()=>{
 const {db}=fakeDb({failAt:100,failCode:"42501"});
 const result=await loadMerchantProducts(db,"wt-store");
 assert.equal(result.data,null);
 assert.equal(result.error.code,"42501");
});
