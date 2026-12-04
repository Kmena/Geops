// Real Chrome + local GEOPS Web/API + disposable PostGIS fixture. No HTTP interception.
async (page) => {
  const errors=[];
  const tileFailures=[];
  let tileRequests=0,tileResponses=0;
  page.on('pageerror',(error)=>errors.push(error.stack??error.message));
  page.on('request',(request)=>{if(request.url().includes('tile.openstreetmap.org')) tileRequests++});
  page.on('response',(response)=>{if(response.url().includes('tile.openstreetmap.org')) tileResponses++});
  page.on('requestfailed',(request)=>{if(request.url().includes('tile.openstreetmap.org'))
    tileFailures.push({url:request.url(),error:request.failure()?.errorText??'unknown'});
  });
  const check=(value,label)=>{if(!value) throw new Error(label)};
  const root='C:/Users/kmena/.codex/worktrees/spec06-map-ux/Geops/output/playwright/spec06-r2/';
  let checks=0;
  const snap=async(name)=>page.screenshot({path:root+name+'.png',fullPage:true});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('http://127.0.0.1:3501/gps/devices');
  const signIn=page.getByRole('button',{name:'Entrar'});
  await signIn.or(page.getByRole('heading',{name:'Mapa y recorrido'})).first().waitFor();
  if(await signIn.isVisible()) {
    await page.getByRole('textbox',{name:'Correo electrónico'}).fill('owner@example.invalid');
    await page.getByRole('textbox',{name:'Contraseña'}).fill('synthetic-password-12345678');
    await signIn.click();
    await page.getByRole('button',{name:'Cerrar sesión'}).waitFor();
    await page.goto('http://127.0.0.1:3501/gps/devices');
  }
  await page.getByRole('heading',{name:'Mapa y recorrido'}).waitFor();
  const deviceResponse=await page.evaluate(async()=>{
    const response=await fetch('/v1/admin/gps-devices');
    return {status:response.status,body:await response.json()};
  });
  const device=deviceResponse.body.items?.find((item)=>item.display_label==='R2 synthetic device')?.device_id;
  if(!device) throw new Error(`R2 device missing from API: ${JSON.stringify(deviceResponse).slice(0,900)}`);
  check(Boolean(device),'R2 device available');checks++;
  await page.locator('.gps-device-selector select').selectOption(device);
  await page.locator('.gps-period-options select').first().selectOption('UTC');
  await page.getByRole('button',{name:'Personalizado'}).click();
  await page.locator('.gps-custom-period input').first().fill('2026-12-02T14:00');
  await page.locator('.gps-custom-period input').nth(1).fill('2026-12-02T15:00');
  await page.getByRole('button',{name:'Aplicar período'}).click();
  const backend=await page.evaluate(async(deviceId)=>{
    const extra=await fetch(`/v1/admin/commercial-extra-visits?device_id=${deviceId}&from=2026-12-02T14%3A00%3A00.000Z&to=2026-12-02T15%3A00%3A00.000Z`);
    const compliance=await fetch('/v1/admin/compliance?from=2026-12-02&to=2026-12-02&agent_id='+
      (await extra.clone().json()).agent_id);
    return {extraStatus:extra.status,extra:await extra.json(),complianceStatus:compliance.status,
      compliance:await compliance.json()};
  },device);
  check(backend.extraStatus===200 && backend.complianceStatus===200,'real API responses');checks++;
  check(backend.extra.items.length===1 && backend.extra.items[0].visit_type==='ADDITIONAL','C verified by backend');checks++;
  check(backend.compliance.items.length===2 && backend.compliance.indicators.accredited_compliance_percent===50,
    'two planned stops and 50 percent route compliance');checks++;
  const search=page.getByRole('searchbox',{name:'Buscar cliente o código'});
  await search.fill('R2_CLIENT');
  await page.locator('.gps-commercial-visible').filter({hasText:'3 sedes visibles'}).waitFor({timeout:20000});
  await page.locator('.gps-commercial-indicators').filter({hasText:'2 paradas asignadas'}).waitFor({timeout:20000});
  const pin= (name)=>page.locator(`.gps-commercial-pin[title*="Sede ${name}"]`);
  await snap('01-multisedes-api');
  for(let zoom=0;zoom<4;zoom++) {
    if((await pin('A').count()) && (await pin('B').count()) && (await pin('C').count())) break;
    if(!(await page.locator('.leaflet-control-zoom-out').count()))
      throw new Error(`zoom control missing: ${errors.join(' | ')} / ${(await page.locator('.gps-map-frame').innerText()).slice(0,500)}`);
    await page.locator('.leaflet-control-zoom-out').click();
  }
  await pin('A').waitFor({timeout:20000});
  await pin('B').waitFor({timeout:20000});
  await pin('C').waitFor({timeout:20000});
  check(await pin('A').evaluate((el)=>el.classList.contains('is-verified')),'A green');checks++;
  check(await pin('B').evaluate((el)=>el.classList.contains('is-pending')),'B yellow');checks++;
  check(await pin('C').evaluate((el)=>el.classList.contains('is-off-route-verified')),'C purple');checks++;
  await snap('02-verde-amarillo-morado-api');
  await pin('A').click();
  await page.getByLabel('Detalle de establecimiento').waitFor();
  await snap('03-visita-programada-verificada-api');
  await page.getByRole('button',{name:'Cerrar detalle'}).click();
  await pin('B').click();
  await snap('04-visita-pendiente-api');
  await page.getByRole('button',{name:'Cerrar detalle'}).click();
  await pin('C').click();
  const card=page.getByLabel('Detalle de visita adicional');
  await card.waitFor();
  check((await card.innerText()).includes('Visita adicional verificada'),'additional visit card');checks++;
  check(!(await card.innerText()).includes('Ruta asignada'),'no fictitious scheduled stop');checks++;
  await snap('05-visita-adicional-api');
  await snap('06-tarjeta-adicional-api');
  await page.locator('.gps-map-layers summary').click();
  await page.getByRole('checkbox',{name:'Geozonas autorizadas'}).check();
  await page.locator('.gps-map-layers summary').click();
  check((await page.locator('.leaflet-overlay-pane path').count())>=3,'geozones visible');checks++;
  await snap('07-geozonas-api');
  await page.getByRole('button',{name:'Cerrar detalle'}).click();
  await snap('08-indicadores-api');
  check((await page.getByLabel('Indicadores de visitas de la ruta').innerText()).includes('1 sedes visitadas fuera de ruta'),
    'extra indicator separate');checks++;
  for(let zoom=0;zoom<7 && !(await page.locator('.gps-commercial-pin.is-cluster').count());zoom++) {
    await page.locator('.leaflet-control-zoom-out').click();
    await page.waitForTimeout(320);
  }
  await page.locator('.gps-commercial-pin.is-cluster').first().waitFor({timeout:3000});
  check((await page.locator('.gps-commercial-pin.is-cluster').count())>0,'actual site clustering');checks++;
  await snap('09-clustering-api');
  await snap('10-ruta-y-recorrido-api');
  await search.fill('R2_OUTSIDE');
  await page.locator('.gps-commercial-visible').filter({hasText:'1 sedes visibles'}).waitFor();
  await pin('D').waitFor();
  check(await pin('D').evaluate((el)=>el.classList.contains('is-not-assigned')),'D grey outside route without verified visit');checks++;
  await snap('13-fuera-de-ruta-sin-visita-api');
  await search.fill('R2_CLIENT');
  await page.locator('.gps-commercial-visible').filter({hasText:'3 sedes visibles'}).waitFor();
  await page.getByRole('button',{name:'Pantalla completa'}).click();
  check(await page.evaluate(()=>Boolean(document.fullscreenElement)),'fullscreen with track and clients');checks++;
  await snap('14-pantalla-completa-api');
  await page.evaluate(()=>document.exitFullscreen());
  await page.locator('.gps-custom-period input').first().fill('2026-12-03T14:00');
  await page.locator('.gps-custom-period input').nth(1).fill('2026-12-03T15:00');
  await page.getByRole('button',{name:'Aplicar período'}).click();
  await page.getByText('Sin jornada comercial autorizada verificable para este período.').waitFor({timeout:20000});
  await snap('11-sin-jornada-api');
  await snap('12-mapa-sin-gps-api');
  check(errors.length===0,`browser errors: ${errors.join(' | ')}`);checks++;
  return {result:'PASS',checks,captures:14,source:'REAL_API_POSTGIS',tiles:{requests:tileRequests,
    responses:tileResponses,failed:tileFailures.length,firstFailure:tileFailures[0]??null}};
}
