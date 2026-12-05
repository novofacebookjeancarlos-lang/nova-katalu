import {test} from "node:test";
import assert from "node:assert/strict";
import {parseCatalogSpreadsheet,readCsvCatalog} from "../src/lib/catalog-import/spreadsheet.ts";
test("Brazilian CSV spreadsheet parses quoted semicolons, cents and categories",()=>{
 const csv="Nome;Preco;Categoria;Descricao;Estoque;Promocao;SKU\n\"Camiseta; bege\";29,90;Moda;Algodão;4;24,90;CAM01";
 const value=parseCatalogSpreadsheet(csv);
 assert.deepEqual(value.categories,["Moda"]);
 assert.equal(value.products[0].name,"Camiseta; bege");
 assert.equal(value.products[0].price_cents,2990);
 assert.equal(value.products[0].sale_price_cents,2490);
 assert.equal(value.products[0].variants[0].stock,4);
});
test("CSV spreadsheet fails closed on executable formulas, invalid prices, column mismatch and excess products",()=>{
 const cases=[
  "nome;preco\nProduto;1,999",
  "nome;preco\nProduto;1e12",
  "nome;preco\nProduto;29,90;extra",
  "nome;preco;superuser\nProduto;29,90;1",
  "nome;preco;promocao\nProduto;10,00;12,00",
  "nome;preco\n"+Array.from({length:101},(_,i)=>"Produto "+i+";10,00").join("\n"),
 ];
 for(const raw of cases)assert.throws(()=>parseCatalogSpreadsheet(raw));
});
test("CSV bytes receive stable per-upload digest, no URL or downloaded media",async()=>{
 const bytes="nome;preco;estoque\nProduto;19,90;1";
 const file=new File([bytes],"loja.csv",{type:"text/csv"});
 const parsed=await readCsvCatalog(file);
 assert.match(parsed.digest,/^[a-f0-9]{64}$/);
 assert.equal(parsed.photos.size,0);
 assert.deepEqual(parsed.products[0].photos,[]);
 assert.equal(parsed.products[0].price_cents,1990);
});

test("CSV repeated produto_id preserves one product, colors, sizes, per-variation prices and stocks",()=>{
 const csv=[
 "produto_id;nome;preco;categoria;descricao;cor;tamanho;estoque;sku_variacao;preco_variacao",
 "ROUPA-01;Camiseta;49,90;Moda;Algodão;Azul;M;10;AZ-M;47,50",
 "ROUPA-01;Camiseta;49,90;Moda;Algodão;Azul;G;7;AZ-G;49,90",
 ].join("\n");
 const data=parseCatalogSpreadsheet(csv);
 assert.equal(data.products.length,1);
 assert.deepEqual(data.categories,["Moda"]);
 const variants=data.products[0].variants;
 assert.equal(variants.length,2);
 assert.deepEqual(variants.map(v=>v.attributes),[{Cor:"Azul",Tamanho:"M"},{Cor:"Azul",Tamanho:"G"}]);
 assert.deepEqual(variants.map(v=>v.stock),[10,7]);
 assert.deepEqual(variants.map(v=>v.price_cents),[4750,4990]);
 assert.deepEqual(variants.map(v=>v.sku),["AZ-M","AZ-G"]);
});
test("CSV product identifier collision and repeated variant cannot create duplicate products",()=>{
 assert.throws(()=>parseCatalogSpreadsheet("produto_id;nome;preco;cor\\nA;Um;10,00;Azul\\nA;Outro;10,00;Verde".replaceAll("\\n","\n")));
 assert.throws(()=>parseCatalogSpreadsheet([
  "produto_id;nome;preco;cor", "A;Um;10,00;Azul", "A;Um;10,00;Azul",
 ].join("\n")));
});
