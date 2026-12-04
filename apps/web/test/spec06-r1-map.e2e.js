// Real browser + local GEOPS API + disposable PostGIS. No HTTP interception.
async (page) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const check = (value, label) => {
    if (!value) throw new Error(label);
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:3501/gps/devices');
  const signIn = page.getByRole('button', { name: 'Entrar' });
  await signIn.or(page.getByRole('heading', { name: 'Mapa y recorrido' })).first().waitFor();
  if (await signIn.isVisible()) {
    await page.getByRole('textbox', { name: 'Correo electrónico' }).fill('owner@example.invalid');
    await page.getByRole('textbox', { name: 'Contraseña' }).fill('synthetic-password-12345678');
    await signIn.click();
    await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();
    await page.goto('http://127.0.0.1:3501/gps/devices');
  }
  await page.getByRole('heading', { name: 'Mapa y recorrido' }).waitFor();
  const created = await page.evaluate(async () => {
    const login = await fetch('/v1/admin/auth/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@example.invalid',
        password: 'synthetic-password-12345678',
      }),
    });
    if (login.status !== 200) throw new Error(`synthetic login ${login.status}`);
    const { csrf_token: csrf } = await login.json();
    const mutate = async (url, body, match) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrf,
          'idempotency-key': crypto.randomUUID(),
          ...(match ? { 'if-match': match } : {}),
        },
        body: JSON.stringify(body),
      });
      if (response.status !== 201) throw new Error(`${url}: ${response.status}`);
      return response.json();
    };
    const code = `R1${Date.now()}`;
    const client = await mutate('/v1/admin/clients', {
      code,
      name: 'Cliente R1 multisedes',
      address: 'Dirección sintética R1',
      site: {
        code: 'SA', name: 'Sede A', address: 'Dirección A', latitude: 14.635, longitude: -90.515,
      },
    });
    const sites = [{ id: client.site_id, latitude: 14.635, longitude: -90.515 }];
    for (const [siteCode, latitude, longitude] of [['SB', 14.645, -90.505], ['SC', 14.625, -90.525]]) {
      const site = await mutate(`/v1/admin/clients/${client.id}/sites`, {
        code: siteCode,
        name: `Sede ${siteCode.slice(-1)}`,
        address: `Dirección ${siteCode}`,
        latitude,
        longitude,
      });
      sites.push({ id: site.id, latitude, longitude });
    }
    for (const [index, site] of sites.entries())
      await mutate(`/v1/admin/clients/${client.id}/sites/${site.id}/geofences`, {
        latitude: site.latitude,
        longitude: site.longitude,
        radius_m: 300 + index * 100,
        min_dwell_s: 600,
        state: 'ACTIVE',
        reason: 'Synthetic R1 map zone',
      }, '"0"');
    return { code, clientId: client.id, sites };
  });
  const response = await page.evaluate(async () => {
    const [map, clients] = await Promise.all([
      fetch('/v1/admin/catalog-map/sites?limit=500'),
      fetch('/v1/admin/clients?limit=100'),
    ]);
    return {
      mapStatus: map.status,
      map: await map.json(),
      clientStatus: clients.status,
      clients: await clients.json(),
    };
  });
  check(response.mapStatus === 200 && response.clientStatus === 200, 'real catalog API responses');
  const rows = response.map.items.filter((item) => item.client_id === created.clientId);
  check(rows.length === 3, 'three persisted establishments in map endpoint');
  check(new Set(rows.map((row) => row.site_id)).size === 3, 'independent site identity');
  check(new Set(rows.map((row) => `${row.latitude},${row.longitude}`)).size === 3,
    'independent coordinates');
  check(new Set(rows.map((row) => row.zone?.radius_m)).size === 3,
    'independent geozones');
  check(response.clients.items.filter((item) => item.id === created.clientId).length === 1,
    'legacy client contract remains one row');
  const refresh = page.getByRole('button', { name: 'Actualizar sedes' });
  if ((await refresh.count()) !== 1)
    throw new Error(`refresh button missing at ${page.url()}: ${(await page.locator('body').innerText()).slice(0, 600)}`);
  await refresh.click();
  const search = page.getByRole('searchbox', { name: 'Buscar cliente o código' });
  await search.fill(created.code);
  try {
    await page.locator('.gps-commercial-visible').filter({ hasText: '3 sedes visibles' }).waitFor({ timeout: 15000 });
  } catch {
    throw new Error(`map did not load three sites: ${pageErrors.join(' | ')}`);
  }
  const visibleLabel = await page.locator('.gps-commercial-visible').innerText();
  if (!visibleLabel.includes('3 sedes visibles'))
    throw new Error(`map did not load three sites: ${visibleLabel}; ${(await page.locator('.gps-map-frame').innerText()).slice(0, 500)}`);
  await page.screenshot({ path: 'C:/Users/kmena/.codex/worktrees/spec06-map-ux/Geops/output/playwright/spec06-r1/01-multisedes-api.png', fullPage: true });
  const pins = page.locator('.gps-commercial-pin');
  check(await pins.count() > 0, 'real catalog rendered as map pins');
  const sitePin = page.locator('.gps-commercial-pin[title*="Sede A"]');
  if (await sitePin.count()) await sitePin.click();
  else {
    await pins.first().click();
    await page.getByLabel('Establecimientos agrupados').getByRole('button', { name: /Sede A/ }).click();
  }
  await page.getByLabel('Detalle de establecimiento').waitFor();
  check((await page.getByLabel('Detalle de establecimiento').textContent()).includes('Sede A'),
    'context card identifies selected establishment');
  await page.screenshot({ path: 'C:/Users/kmena/.codex/worktrees/spec06-map-ux/Geops/output/playwright/spec06-r1/02-tarjeta-api.png', fullPage: true });
  await page.locator('.gps-map-layers summary').click();
  await page.getByRole('checkbox', { name: 'Geozonas autorizadas' }).check();
  await page.locator('.gps-map-layers summary').click();
  check((await page.locator('.leaflet-overlay-pane path').count()) >= 3, 'three real geozones drawn');
  await page.getByRole('button', { name: 'Cerrar detalle' }).click();
  await page.screenshot({ path: 'C:/Users/kmena/.codex/worktrees/spec06-map-ux/Geops/output/playwright/spec06-r1/03-geozonas-api.png', fullPage: true });
  return { result: 'PASS', checks: 9, clientId: created.clientId };
}
