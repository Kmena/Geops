async (page) => {
  const base = 'http://127.0.0.1:56306/spec06-lab.html';
  await page.goto(`${base}?commercial=1&clients=50&count=24`);
  await page.locator('.gps-planned-route').waitFor({ state: 'attached' });
  const host = await page.locator('.leaflet-container').elementHandle();
  const requests = [];
  const record = (request) => requests.push(request.url());
  page.on('request', record);
  await page.getByLabel('Ruta de la jornada').selectOption('lab-route-b');
  const routeChanged = await page.getByLabel('Ruta de la jornada').inputValue();
  await page.getByLabel('Buscar cliente o código').fill('C-0020');
  const searchCount = await page.locator('.gps-commercial-visible').textContent();
  await page.getByLabel('Buscar cliente o código').fill('');
  await page.getByText('Capas del mapa').click();
  await page.getByLabel('Clientes y sedes').uncheck();
  const hiddenPins = await page.locator('.gps-commercial-pin:visible').count();
  await page.getByLabel('Clientes y sedes').check();
  await page.getByText('Capas del mapa').click();
  await page.getByRole('button', { name: 'Añadir posición sintética' }).click();
  await page.getByText('25 posiciones').waitFor();
  const hostAfterGps = await host.evaluate((element) => element.isConnected);
  await page.getByRole('button', { name: 'Cambiar contexto sintético' }).click();
  const noRouteAfterDevice = await page.getByText('Sin ruta vinculada verificable para este dispositivo y período.').count();
  const hostAfterDevice = await host.evaluate((element) => element.isConnected);
  page.off('request', record);
  await page.goto(`${base}?commercial=1&catalog=forbidden&clients=50&count=24`);
  const forbiddenNotice = await page.getByText('Sin permiso para consultar clientes y sedes.').count();
  await page.goto(`${base}?commercial=1&catalog=empty&clients=50&count=24`);
  const emptyNotice = await page.getByText('No hay clientes con sede disponible en el catálogo.').count();
  return {
    routeChanged,
    searchCount,
    hiddenPins,
    hostAfterGps,
    hostAfterDevice,
    noRouteAfterDevice,
    forbiddenNotice,
    emptyNotice,
    apiRequestsDuringInteractions: requests.filter((url) => url.includes('/api/')).length,
  };
}
