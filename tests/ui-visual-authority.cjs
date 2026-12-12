const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,"..");
const css=["src/ui/vitrina/tokens.css","src/ui/vitrina/primitives.css","src/ui/vitrina/layout.css","src/features/commercial-ui/commercial-ui.css","src/features/commercial-ui/initial-checkout.css","src/features/commercial-ui/pix-checkout.css"].filter(p=>fs.existsSync(path.join(root,p))).map(p=>fs.readFileSync(path.join(root,p),"utf8")).join("\n");
const output=process.env.VISUAL_AUTHORITY_DIR||"artifacts/visual-authority";
function document(){
 return '<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
 '*,*:before,*:after{box-sizing:border-box}body{margin:0;min-width:320px;font:400 16px/1.5 system-ui;background:var(--vt-canvas)}h2,h3,p{margin:0}' +css+'</style></head><body>'+
 '<main style="max-width:980px;margin:auto;padding:16px;display:grid;gap:24px">'+
 '<section id="account" class="vt-card vt-panel"><header class="vt-card-header"><div><h2>Assinatura</h2><p>Acesso liberado após confirmação do pagamento.</p></div></header>'+
 '<div class="commercial-action-bar"><span class="vt-badge">Acesso vigente</span><button class="vt-button" data-variant="secondary">Consultar situação</button></div>'+
 '<div class="vt-inline-status" data-tone="success"><svg width="17" height="17" aria-hidden="true"></svg>Seu acesso está vigente. <a href="/painel">Ir para o painel</a></div></section>'+
 '<section id="finance" class="vt-card vt-panel"><header class="vt-card-header"><div><h2>Financeiro da assinatura</h2><p>Valores e itens apurados pelo servidor.</p></div></header>'+
 '<div class="commercial-summary"><div><span>Mensalidade paga</span><strong>R$ 19,90</strong></div><div><span>Próxima mensalidade</span><strong>R$ 19,90</strong></div><div><span>Próximo vencimento</span><strong>06/01/2027</strong></div></div>'+
 '<div class="commercial-action-bar vt-action-bar"><button class="vt-button" data-variant="secondary">Cancelar na próxima renovação</button></div>'+
 '<h3 class="commercial-section-title">Últimas cobranças</h3>'+
 '<article class="commercial-pending commercial-invoice"><div class="commercial-invoice-heading"><strong>R$ 19,90</strong><span>06/12/2026 · Pago</span></div>'+
 '<ul class="commercial-quote-list"><li><span>Loja virtual · 1 un.</span><strong>R$ 19,90</strong></li></ul></article></section>'+
 '<div class="first-checkout"><main class="first-checkout-main"><div class="first-checkout-heading"><h1>Finalize sua contratação.</h1><p>Informe seus dados e pague com Pix.</p></div>'+
 '<div class="first-checkout-grid" data-stage="payment" data-summary="true"><div class="first-checkout-content">'+
 '<section id="payment" class="vt-card vt-panel"><header class="vt-card-header"><div><h2>Dados de cobrança</h2><p>Preencha seus dados.</p></div></header>'+
 '<div class="commercial-action-bar"><button class="vt-button">Gerar código Pix</button><button class="vt-button">Consultar pagamento</button></div>'+
 '<div class="vt-inline-status">Aguardando confirmação</div><div class="pix-checkout"><header class="pix-checkout-header"><h2>Pague com Pix</h2></header>'+
 '<div class="pix-checkout-body"><div class="pix-qr">QR Code</div><div class="pix-checkout-details"><div class="pix-total"><div><span>Total</span><strong>R$ 19,90</strong></div></div>'+
 '<label>Pix Copia e Cola</label><div class="pix-copy"><input value="000201" readonly><button class="vt-button">Copiar código</button></div></div></div></div></section></div>'+
 '<aside class="first-checkout-summary"><h2>Seu pedido</h2><strong>R$ 19,90</strong></aside></div></main></div></main></body></html>';
}
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({headless:true});
 try{for(const width of (process.env.UI_CSS_WIDTHS||'375,768,1280').split(',').map(Number)){
   const page=await browser.newPage({viewport:{width,height:900}});
   try{
    await page.setContent(document(),{waitUntil:"load"});
    const result=await page.evaluate(()=>{
     const rect=s=>document.querySelector(s).getBoundingClientRect();
     const gap=(a,b)=>Math.round(rect(b).top-rect(a).bottom);
     return {
      headerGap:gap("#finance .vt-card-header","#finance .commercial-summary"),
      actionTitleGap:gap("#finance .commercial-action-bar","#finance .commercial-section-title"),
      titleInvoiceGap:gap("#finance .commercial-section-title","#finance .commercial-invoice"),
      checkoutGap:gap("#payment .vt-card-header","#payment .commercial-action-bar"),
      accountGap:gap("#account .commercial-action-bar","#account .vt-inline-status"),
      overflow:document.documentElement.scrollWidth>innerWidth+1,
      iconCount:document.querySelectorAll("#account .vt-inline-status svg").length,
     };
    });
    for(const field of ["headerGap","actionTitleGap","titleInvoiceGap","checkoutGap","accountGap"])
      assert.ok(result[field]>=12,width+"px "+field+" = "+result[field]+"px, expected at least 12");
    assert.equal(result.overflow,false,width+"px must not overflow");
    assert.equal(result.iconCount,1);
    await page.screenshot({path:path.join(output,"commercial-"+width+".png"),fullPage:true,animations:"disabled"});
    console.log(JSON.stringify({width,...result}));
   }finally{await page.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
