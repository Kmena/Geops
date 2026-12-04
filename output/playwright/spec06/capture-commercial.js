async (page) => {
  const base = 'http://127.0.0.1:56306/spec06-lab.html';
  const dir = 'output/playwright/spec06';
  const capture = async (number, name) => {
    await page.waitForTimeout(250);
    await page
      .waitForFunction(() => {
        const tiles = [...document.querySelectorAll('.leaflet-tile')];
        return !tiles.length || tiles.every((tile) => tile.classList.contains('leaflet-tile-loaded'));
      }, null, { timeout: 6000 })
      .catch(() => {});
    await page.screenshot({ path: `${dir}/${String(number).padStart(2, '0')}-${name}-fixture.png`, fullPage: true });
  };
  const open = async (search) => {
    await page.goto(`${base}?${search}`);
    await page.locator('.leaflet-container').waitFor({ timeout: 30000 });
    await page.locator('.gps-commercial-panel').waitFor();
    await page.waitForTimeout(350);
  };
  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  await open('commercial=1&clients=50&count=24');
  await capture(1, 'gps-clients');
  const starterCluster = page.locator('.gps-commercial-pin.is-cluster').first();
  if (await starterCluster.count()) {
    await starterCluster.dispatchEvent('click');
    await page.getByRole('button', { name: 'Acercar agrupación' }).click();
    await page.getByRole('button', { name: 'Cerrar agrupación' }).click();
  }
  await capture(2, 'visited-pending');
  const nextCluster = page.locator('.gps-commercial-pin.is-cluster').first();
  if (await nextCluster.count()) {
    await nextCluster.dispatchEvent('click');
    await page.getByRole('button', { name: 'Acercar agrupación' }).click();
    await page.getByRole('button', { name: 'Cerrar agrupación' }).click();
  }
  await capture(3, 'all-states');
  await page.getByLabel('Mostrar').selectOption('unassigned');
  await capture(4, 'outside-route');
  await page.getByLabel('Mostrar').selectOption('all');
  await open('commercial=1&clients=650&count=24');
  await capture(5, 'sites-650');
  await page.getByRole('button', { name: 'Alejar mapa' }).click();
  await capture(6, 'clusters-low-zoom');
  for (let step = 0; step < 3; step += 1) {
    const pin = page.locator('.gps-commercial-pin.is-cluster').first();
    if (await pin.count()) {
      await pin.dispatchEvent('click');
      await page.getByRole('button', { name: 'Acercar agrupación' }).click();
      await page.waitForTimeout(250);
    }
  }
  if (await page.getByRole('button', { name: 'Cerrar agrupación' }).count())
    await page.getByRole('button', { name: 'Cerrar agrupación' }).click();
  await capture(7, 'pins-high-zoom');
  await open('commercial=1&clients=50&count=24');
  const firstCluster = page.locator('.gps-commercial-pin.is-cluster').first();
  if (await firstCluster.count()) {
    await firstCluster.dispatchEvent('click');
    await page.getByRole('button', { name: 'Acercar agrupación' }).click();
  }
  const pin = page.locator('.gps-commercial-pin:not(.is-cluster)').first();
  const clusterChoice = page.locator('.gps-commercial-card li button').first();
  if (await clusterChoice.count()) await clusterChoice.click();
  else if (await pin.count()) await pin.dispatchEvent('click');
  await capture(8, 'selected-client');
  await capture(9, 'context-card');
  await page.getByText('Capas del mapa').click();
  await page.getByLabel('Mostrar').selectOption('visited');
  await page.getByLabel('Geozonas autorizadas').check();
  await page.getByText('Capas del mapa').click();
  await capture(10, 'geozones');
  await page.getByLabel('Mostrar').selectOption('all');
  await page.getByText('Capas del mapa').click();
  await page.getByLabel('Geozonas autorizadas').uncheck();
  await page.getByText('Capas del mapa').click();
  if (await page.getByRole('button', { name: 'Cerrar detalle' }).count())
    await page.getByRole('button', { name: 'Cerrar detalle' }).click();
  await capture(11, 'planned-observed');
  await page.getByLabel('Mostrar').selectOption('pending');
  await capture(12, 'filters');
  await page.getByLabel('Mostrar').selectOption('all');
  if (await page.getByRole('button', { name: 'Cerrar detalle' }).count())
    await page.getByRole('button', { name: 'Cerrar detalle' }).click();
  await page.getByRole('button', { name: 'Actualizar estados sintéticos' }).click();
  const provisionalPin = page.locator('.gps-commercial-pin.is-pending').first();
  if (await provisionalPin.count()) await provisionalPin.dispatchEvent('click');
  await capture(13, 'provisional');
  await open('commercial=1&catalog=empty&clients=50&count=24');
  await capture(14, 'empty-catalog');
  await open('commercial=1&route=none&clients=50&count=24');
  await capture(15, 'no-route');
  await open('commercial=1&clients=50&count=24');
  await page.getByRole('button', { name: 'Pantalla completa' }).click();
  await capture(16, 'fullscreen');
  const fullscreen = await page.evaluate(() => Boolean(document.fullscreenElement));
  await page.getByRole('button', { name: 'Salir de pantalla completa' }).click();
  return { screenshots: 16, fullscreen };
}
