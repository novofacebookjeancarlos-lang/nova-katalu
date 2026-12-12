import {test} from "node:test";
import assert from "node:assert/strict";
import {unzipSync,strFromU8} from "fflate";
import {csvCell,reportTable,reportCsv,reportXlsx} from "../src/features/erp-export/export-format.ts";
test("CSV protege fórmulas, preserva centavos e omite dados pessoais",()=>{
 assert.equal(csvCell("=1+1"),'"\'=1+1"');
 assert.equal(csvCell("  @SUM(A1)"),'"\'  @SUM(A1)"');
 assert.equal(csvCell('A"B'),'"A""B"');
 const table=reportTable("orders",[{id:"x",total:12345,buyer:"CLIENTE PRIVADO",phone:"123",email:"a@b"}],false);
 assert.ok(!table.headers.includes("Cliente"));const csv=reportCsv(table);
 assert.ok(csv.includes("123,45"));assert.ok(!csv.includes("CLIENTE PRIVADO"));
});
test("XLSX gera pacote Open XML com strings inline, nunca fórmulas",()=>{
 const bytes=reportXlsx({headers:["Produto","Preço"],rows:[["=1+1",12.34],["<A & B>",-3.5]]});
 const files=unzipSync(bytes);assert.ok(files["[Content_Types].xml"]);
 const sheet=strFromU8(files["xl/worksheets/sheet1.xml"]);assert.ok(sheet.includes('t="inlineStr"'));assert.ok(sheet.includes("=1+1"));assert.ok(!sheet.includes("<f>"));assert.ok(sheet.includes("&lt;A &amp; B&gt;"));assert.ok(sheet.includes("<v>12.34</v>"));
});
