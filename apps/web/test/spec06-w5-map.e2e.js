// Real Chrome, local Web/API, disposable PostGIS; no HTTP interception.
async (page) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  const root = 'C:/Users/kmena/.codex/worktrees/spec06-map-ux/Geops/output/playwright/spec06-w5/';
  const check = (condition, label) => {
    if (!condition) throw new Error(label);
  };
  let checks = 0;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:3501/login');
  await page
    .locator('input[name="email"]')
    .or(page.getByRole('button', { name: 'Cerrar sesión' }))
    .first()
    .waitFor();
  if (await page.locator('input[name="email"]').isVisible()) {
    await page.locator('input[name="email"]').fill('owner@example.invalid');
    await page.locator('input[name="password"]').fill('synthetic-password-12345678');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();
  }
  await page.goto('http://127.0.0.1:3501/gps/devices');
  await page.getByRole('heading', { name: 'Mapa y recorrido' }).waitFor();
  const devices = await page.evaluate(async () => {
    const response = await fetch('/v1/admin/gps-devices');
    return (await response.json()).items;
  });
  const device = devices.find((item) => item.display_label === 'R2 synthetic device')?.device_id;
  check(Boolean(device), 'R2 synthetic device available');
  checks++;
  await page.locator('.gps-device-selector select').selectOption(device);
  await page.locator('.gps-period-options select').first().selectOption('UTC');
  await page.getByRole('button', { name: 'Personalizado' }).click();
  const apply = async (from, to) => {
    await page.locator('.gps-custom-period input').first().fill(from);
    await page.locator('.gps-custom-period input').nth(1).fill(to);
    await page.getByRole('button', { name: 'Aplicar período' }).click();
  };
  await apply('2026-12-04T15:00', '2026-12-04T16:00');
  const search = page.getByRole('searchbox', { name: 'Buscar cliente o código' });
  await search.fill('R2_CLIENT');
  await page.locator('.gps-commercial-panel-controls select').first().waitFor({ timeout: 20000 });
  check(
    await page
      .locator('.gps-commercial-panel-controls select')
      .first()
      .evaluate((el) => el.disabled && el.value === ''),
    'route selector confirms no assigned route',
  );
  checks++;
  const extra = await page.evaluate(async (id) => {
    const response = await fetch(
      `/v1/admin/commercial-extra-visits?device_id=${id}&from=2026-12-04T15%3A00%3A00.000Z&to=2026-12-04T16%3A00%3A00.000Z`,
    );
    return { status: response.status, body: await response.json() };
  }, device);
  check(
    extra.status === 200 &&
      extra.body.items.length === 1 &&
      extra.body.items[0].visit_type === 'ADDITIONAL',
    'verified additional visit without route from real API',
  );
  checks++;
  const pinC = page.locator('.gps-commercial-pin[title*="Sede C"]');
  for (let zoom = 0; zoom < 5 && !(await pinC.count()); zoom++)
    await page.locator('.leaflet-control-zoom-out').click();
  await page
    .locator('.gps-commercial-pin.is-off-route-verified[title*="Sede C"]')
    .waitFor({ timeout: 20000 });
  check(
    await pinC.evaluate((el) => el.classList.contains('is-off-route-verified')),
    'no-route C is purple',
  );
  checks++;
  await pinC.click();
  await page.getByLabel('Detalle de visita adicional').waitFor();
  await page.screenshot({
    path: root + '15-sin-ruta-visita-adicional-verificada-api.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Cerrar detalle' }).click();
  await apply('2026-12-05T14:00', '2026-12-05T16:00');
  await page
    .locator('.gps-commercial-indicators')
    .filter({ hasText: '1 no verificables' })
    .waitFor({ timeout: 20000 });
  const compliance = await page.evaluate(async () => {
    const response = await fetch('/v1/admin/compliance?from=2026-12-05&to=2026-12-05');
    return { status: response.status, body: await response.json() };
  });
  check(
    compliance.status === 200 &&
      compliance.body.items.some((item) => item.status === 'INSUFFICIENT_EVIDENCE'),
    'insufficient evidence comes from real compliance API',
  );
  checks++;
  const pinB = page.locator('.gps-commercial-pin[title*="Sede B"]');
  for (let zoom = 0; zoom < 5 && !(await pinB.count()); zoom++)
    await page.locator('.leaflet-control-zoom-out').click();
  await page
    .locator('.gps-commercial-pin.is-unverifiable[title*="Sede B"]')
    .waitFor({ timeout: 20000 });
  check(
    await pinB.evaluate((el) => el.classList.contains('is-unverifiable')),
    'B is marked not verifiable',
  );
  checks++;
  await pinB.click();
  await page.getByLabel('Detalle de establecimiento').waitFor();
  await page.screenshot({ path: root + '16-visita-no-verificable-api.png', fullPage: true });
  await page.getByRole('button',{name:'Cerrar detalle'}).click();
  await page.evaluate(()=>performance.clearResourceTimings());
  const initialStart=Date.now();
  await apply('2026-12-02T14:00','2026-12-02T16:00');
  await page.getByText(/geometría visual simplificada/).waitFor({timeout:30000});
  const initialCompleteMs=Date.now()-initialStart;
  const integrity=await page.locator('.gps-track-integrity').innerText();
  check(integrity.includes('Recorrido completo') && integrity.includes('simplificada'),
    'long track is complete and visibly simplified');checks++;
  await page.locator('.gps-device-disclosure summary').click();
  await page.getByRole('button',{name:'Primera página original'}).click();
  await page.locator('.gps-position-section tbody tr').first().waitFor();
  check((await page.locator('.gps-position-section tbody tr').count())===100,
    'diagnostic table reads original 100-position page');checks++;
  await page.screenshot({path:root+'17-recorrido-extenso-y-originales-api.png',fullPage:true});
  const warmRefreshMs=[];
  for(let repetition=0;repetition<2;repetition++) {
    const begun=Date.now();
    await Promise.all([
      page.waitForResponse((response)=>response.url().includes('/locations/preview?')),
      page.getByRole('button',{name:'Actualizar',exact:true}).click(),
    ]);
    warmRefreshMs.push(Date.now()-begun);
  }
  await page.getByText('Consultando asignaciones…').waitFor({state:'hidden'});
  await page.getByText(/geometría visual simplificada/).waitFor();
  // The fitted track can start near the zoom ceiling. Reserve three
  // available levels before timing three actual zoom-in actions.
  const zoomOut = page.getByRole('button', {name:'Alejar mapa'});
  for (let zoom = 0; zoom < 3; zoom++) {
    await zoomOut.click();
  }
  const zoomStart=Date.now();
  for(let zoom=0;zoom<3;zoom++) {
    await page.locator('.leaflet-control-zoom-in').click();
    await page.waitForTimeout(50);
  }
  const zoomThreeClicksMs=Date.now()-zoomStart;
  const browser=await page.evaluate(()=>{
    const resources=performance.getEntriesByType('resource');
    return {
      http_requests:resources.length,
      api_requests:resources.filter((entry)=>entry.name.includes('/v1/admin/')).length,
      transfer_bytes:resources.reduce((sum,entry)=>sum+(entry.transferSize||0),0),
      heap_mib:performance.memory ? Number((performance.memory.usedJSHeapSize/1048576).toFixed(1)) : null,
      rendered_paths:document.querySelectorAll('.leaflet-overlay-pane path').length,
      rendered_pins:document.querySelectorAll('.gps-commercial-pin').length,
    };
  });
  await page.locator('.gps-device-disclosure summary').click();
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(200);
  await page.getByRole('button',{name:'Centrar recorrido'}).click();
  await page.locator('.gps-commercial-indicators').filter({hasText:'1 verificadas'}).waitFor({timeout:30000});
  await page.waitForTimeout(350);
  const mobile=await page.evaluate(()=>({
    viewport:window.innerWidth,document_width:document.documentElement.scrollWidth,
    visible_track_paths:[...document.querySelectorAll('.leaflet-overlay-pane path')]
      .filter((path)=>{const box=path.getBoundingClientRect();const map=document.querySelector('.leaflet-container').getBoundingClientRect();return box.width>0&&box.height>0&&box.right>map.left&&box.left<map.right&&box.bottom>map.top&&box.top<map.bottom}).length,
  }));
  check(mobile.document_width<=mobile.viewport+2,'mobile layout has no document overflow');checks++;
  check(mobile.visible_track_paths>0,'mobile map shows track after recentering');checks++;
  await page.locator('.leaflet-control-zoom-in').focus();
  await page.keyboard.press('Enter');
  check(await page.locator('.leaflet-control-zoom-in').evaluate((el)=>el===document.activeElement),
    'zoom control remains keyboard operable');checks++;
  await page.screenshot({path:root+'18-recorrido-extenso-movil.png',fullPage:true});
  check(errors.length === 0, `browser errors: ${errors.join(' | ')}`);
  checks++;
  return { result: 'PASS', checks, captures: 4, source: 'REAL_API_POSTGIS',
    browser:{...browser,initial_complete_ms:initialCompleteMs,warm_refresh_http_ms:warmRefreshMs,
      zoom_three_clicks_ms:zoomThreeClicksMs,sample_count:3} };
}
