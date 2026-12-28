const {
  exchangeEmbeddedSignupCode,
  createBusinessCatalog,
  connectWabaCatalog
} = require('./metaGraphClient');

beforeEach(() => {
  process.env.META_GRAPH_VERSION = 'v23.0';
  process.env.META_APP_ID = 'app';
  process.env.META_APP_SECRET = 'secret';
  global.fetch = jest.fn();
});

afterEach(() => {
  delete global.fetch;
});

test('una respuesta no JSON de Meta se reporta como 502', async () => {
  global.fetch.mockResolvedValue({
    ok: false,
    status: 503,
    text: async () => '<html>unavailable</html>'
  });

  await expect(exchangeEmbeddedSignupCode('code-1')).rejects.toMatchObject({
    status: 502,
    message: 'No se pudo contactar la API de Meta.'
  });
});

test('crea el catálogo de la ciudad en el negocio de Meta', async () => {
  global.fetch.mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ id: 'cat-9' })
  });

  await expect(createBusinessCatalog('biz-1', 'tok', {
    name: 'MiauMiau MAZATLAN',
    vertical: 'commerce'
  })).resolves.toEqual({ id: 'cat-9' });

  const [url, options] = global.fetch.mock.calls[0];
  expect(String(url)).toContain('/v23.0/biz-1/owned_product_catalogs');
  expect(options.method).toBe('POST');
  expect(options.headers.Authorization).toBe('Bearer tok');
  expect(JSON.parse(options.body)).toEqual({ name: 'MiauMiau MAZATLAN', vertical: 'commerce' });
});

test('conecta el catálogo a la WABA', async () => {
  global.fetch.mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ success: true })
  });

  await expect(connectWabaCatalog('waba-1', 'cat-9', 'tok')).resolves.toEqual({ success: true });

  const [url, options] = global.fetch.mock.calls[0];
  expect(String(url)).toContain('/v23.0/waba-1/product_catalogs');
  expect(String(url)).toContain('catalog_id=cat-9');
  expect(options.method).toBe('POST');
});
