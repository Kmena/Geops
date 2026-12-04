async (page) => {
  await page.goto('http://127.0.0.1:56306/spec06-lab.html?scenario=normal');
  await page.locator('.gps-map-freshness').waitFor();
  const host = await page.locator('.leaflet-container').elementHandle();
  await page.getByRole('button', { name: 'Acercar mapa' }).click();
  const tileZoomBefore = await page.locator('.leaflet-tile').first().getAttribute('src');
  await page.getByRole('button', { name: 'Añadir posición sintética' }).click();
  await page.getByText('25 posiciones').waitFor();
  const tileZoomAfter = await page.locator('.leaflet-tile').first().getAttribute('src');
  const hostAfterUpdate = await host.evaluate((element) => element.isConnected);
  await page.getByRole('button', { name: 'Seguir última' }).click();
  const followEnabled = await page.getByRole('button', { name: 'Siguiendo última' }).getAttribute('aria-pressed');
  const box = await page.locator('.leaflet-container').boundingBox();
  if (!box) throw new Error('Map has no bounding box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 70, { steps: 8 });
  await page.mouse.up();
  const followSuspended = await page.getByRole('button', { name: 'Seguir última' }).getAttribute('aria-pressed');
  await page.getByRole('button', { name: 'Seguir última' }).click();
  const followReactivated = await page.getByRole('button', { name: 'Siguiendo última' }).getAttribute('aria-pressed');
  await page.getByRole('button', { name: 'Cambiar contexto sintético' }).click();
  const followAfterContext = await page.getByRole('button', { name: 'Seguir última' }).getAttribute('aria-pressed');
  const hostAfterContext = await host.evaluate((element) => element.isConnected);
  await page.getByRole('button', { name: 'Pantalla completa' }).click();
  const fullscreen = await page.evaluate(() => Boolean(document.fullscreenElement));
  await page.getByRole('button', { name: 'Salir de pantalla completa' }).click();
  return { tileZoomBefore, tileZoomAfter, hostAfterUpdate, hostAfterContext, followEnabled, followSuspended, followReactivated, followAfterContext, fullscreen };
}
