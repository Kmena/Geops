// Playwright CLI function. The runner supplies the fixture index and output directory.
async (page) => {
  const index = __W6_INDEX__;
  const output = __W6_OUTPUT__;
  const [sites, points] = [[50,1000],[650,10000],[650,100000],[2000,50000],[5000,100000]][index];
  const date = `2026-11-${10+index}`;
  const check = (value, label) => { if (!value) throw new Error(label); };
  const errors=[];
  page.on('pageerror',(error)=>errors.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await page.goto('http://127.0.0.1:3501/login');
  const login=page.locator('input[name="email"]');
  const logout=page.getByRole('button',{name:'Cerrar sesión'});
  await login.or(logout).first().waitFor();
  if(await login.isVisible()){
    await login.fill('owner@example.invalid');
    await page.locator('input[name="password"]').fill('synthetic-password-12345678');
    await page.getByRole('button',{name:'Entrar'}).click();
    await logout.waitFor();
  }
  await page.goto('http://127.0.0.1:3501/gps/devices');
  await page.getByRole('heading',{name:'Mapa y recorrido'}).waitFor();
  const device=await page.evaluate(async()=>{
    const response=await fetch('/v1/admin/gps-devices');
    return (await response.json()).items.find((item)=>item.display_label==='W6 browser track')?.device_id;
  });
  check(device,'persisted GPS device');
  await page.locator('.gps-device-selector select').selectOption(device);
  await page.locator('.gps-period-options select').first().selectOption('UTC');
  await page.getByRole('button',{name:'Personalizado'}).click();
  await page.locator('.gps-custom-period input').first().fill(`${date}T12:00`);
  await page.locator('.gps-custom-period input').nth(1).fill(`${date}T15:00`);
  await page.getByRole('searchbox',{name:'Buscar cliente o código'}).fill('W6_MAP');
  await page.evaluate(()=>performance.clearResourceTimings());
  const samples=[];
  let preview;
  for(let repetition=0;repetition<3;repetition++){
    const started=Date.now();
    const responsePromise=page.waitForResponse((response)=>response.url().includes('/locations/preview?')&&response.url().includes(date),{timeout:45000});
    if(repetition===0) await page.getByRole('button',{name:'Aplicar período'}).click();
    else await page.getByRole('button',{name:'Actualizar',exact:true}).click();
    const response=await responsePromise;
    check(response.status()===200,'preview HTTP 200');
    const downloaded=await response.body();
    const downloadMs=Date.now()-started;
    preview=JSON.parse(downloaded.toString());
    await page.getByText(/Recorrido completo del intervalo seleccionado/).waitFor({timeout:45000});
    await page.locator('.leaflet-overlay-pane path').first().waitFor({timeout:15000});
    samples.push({download_ms:downloadMs,complete_ms:Date.now()-started,bytes:downloaded.length});
  }
  check(preview.complete&&preview.total_count===points,'complete interval with exact original total');
  check(preview.display_count<=5000&&preview.items.length===preview.display_count,'visual geometry is bounded');
  check(preview.items[0].captured_at===`${date}T12:00:00.000Z`,'original start preserved');
  const expectedEnd=new Date(Date.parse(`${date}T12:00:00.000Z`)+(points-1)*50+600000).toISOString();
  check(preview.items.at(-1).captured_at===expectedEnd,'original end preserved');
  check(preview.items.every((point,i)=>i===0||point.captured_at>preview.items[i-1].captured_at),'chronological geometry');
  check(preview.items.some((point)=>point.visual_break_before&&point.visual_break_reason==='TEMPORAL'),'gap retained');
  const originals=await page.evaluate(async({device,date})=>{
    const url=`/v1/admin/devices/${device}/locations?from=${date}T12%3A00%3A00.000Z&to=${date}T15%3A00%3A00.000Z&limit=100`;
    const headers={'x-geops-access-reason':'W6 synthetic chronology verification'};
    const first=await fetch(url,{headers});
    const a=await first.json();
    const second=await fetch(`${url}&cursor=${encodeURIComponent(a.next_cursor)}`,{headers});
    const b=await second.json();
    return {a:first.status,b:second.status,first:a.items,second:b.items};
  },{device,date});
  check(originals.a===200&&originals.b===200&&originals.first.length===100&&originals.second.length===100,'original positions paginate');
  check(originals.first[0].captured_at===expectedEnd&&originals.first.at(-1).captured_at>originals.second[0].captured_at,'original cursor preserves order');
  const zoomStart=Date.now();
  await page.locator('.leaflet-control-zoom-in').click();
  const zoomMs=Date.now()-zoomStart;
  const map=page.locator('.leaflet-container');
  const box=await map.boundingBox();
  check(box,'visible map');
  const panStart=Date.now();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+60,box.y+box.height/2,{steps:6});
  await page.mouse.up();
  const panMs=Date.now()-panStart;
  await page.getByRole('button',{name:'Centrar recorrido'}).click();
  const resources=await page.evaluate(()=>{
    const entries=performance.getEntriesByType('resource');
    return {http_requests:entries.length,api_requests:entries.filter((entry)=>entry.name.includes('/v1/')).length,
      heap_mib:performance.memory?Math.round(performance.memory.usedJSHeapSize/104857.6)/10:null,
      rendered_paths:document.querySelectorAll('.leaflet-overlay-pane path').length};
  });
  await page.locator('.gps-map-section').screenshot({path:`${output}/map-${sites}-${points}.png`});
  check(errors.length===0,'no unhandled browser errors');
  return {result:'PASS',sites_in_W6_catalog:sites,positions:points,vertices:preview.display_count,
    complete:preview.complete,original_pages:2,samples,zoom_action_ms:zoomMs,pan_action_ms:panMs,...resources};
}
