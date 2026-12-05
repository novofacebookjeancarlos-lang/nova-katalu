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
