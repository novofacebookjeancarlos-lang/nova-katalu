from playwright.sync_api import sync_playwright
from pathlib import Path
import json
base=Path(__file__).parent
records=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in (375,390,768,1280,1440,1920):
  page=browser.new_page(viewport={'width':width,'height':1000},device_scale_factor=1)
  errors=[]; requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda req:requests.append(req.url) if req.url.startswith(('http:','https:')) and not req.url.startswith('http://127.0.0.1:8765/') else None)
  page.set_content((base/'prototipo.html').read_text(),wait_until='load')
  for route,heading in [('dashboard','Visão geral'),('products','Produtos'),('new','Cadastrar produto'),('orders','Pedidos')]:
   page.evaluate('(x)=>location.hash=x',route)
   page.get_by_role('heading',name=heading,exact=True).wait_for()
   width_actual=page.evaluate('document.documentElement.scrollWidth')
   assert width_actual==width,(route,width,width_actual)
   if width in (390,1440):page.screenshot(path=str(base/f'{route}-{width}.png'),full_page=True)
   records.append({'width':width,'route':route,'scrollWidth':width_actual})
  page.get_by_label('Buscar pedidos').fill('Mariana');assert page.locator('tbody tr').count()==1
  page.get_by_role('button',name='#1048').click();page.get_by_role('dialog').wait_for();page.get_by_role('button',name='Fechar',exact=True).click()
  page.evaluate('location.hash="products"');page.get_by_role('heading',name='Produtos',exact=True).wait_for()
  page.get_by_label('Buscar produtos').fill('Tênis');assert page.locator('tbody tr').count()==1
  page.get_by_role('button',name='Limpar').click();page.get_by_role('button',name='Próxima página').click();assert page.locator('tbody tr').count()==2
  page.get_by_role('button',name='Cadastrar produto',exact=True).click();page.get_by_role('heading',name='Cadastrar produto').wait_for()
  page.get_by_label('Nome do produto').fill('Produto teste');page.get_by_label('Preço de venda (R$)').fill('99.90');page.get_by_label('Quantidade em estoque').fill('8');page.get_by_role('button',name='Adicionar',exact=True).click();page.get_by_label('Nome da variação 1').fill('M');page.get_by_role('button',name='Salvar produto').click();page.get_by_role('heading',name='Produtos',exact=True).wait_for();page.get_by_role('button',name='Produto teste',exact=True).wait_for()
  if width<=760:
   page.get_by_role('button',name='Abrir menu').click();assert page.locator('#rail').is_visible();page.locator('#nav').get_by_role('link',name='Pedidos',exact=False).click();page.get_by_role('heading',name='Pedidos',exact=True).wait_for();assert not page.locator('#rail').is_visible()
  assert not errors,errors;assert not requests,requests
  page.close()
 browser.close()
(base/'validacao-prototipo.json').write_text(json.dumps({'status':'PASS','browser':'Chromium local','scope':'prototype only, no live database or API','geometry':records,'interactionWidths':[375,390,768,1280,1440,1920],'networkRequests':0,'pageErrors':0},indent=2))
print('PASS',len(records),'geometry cases, 6 interaction journeys')
