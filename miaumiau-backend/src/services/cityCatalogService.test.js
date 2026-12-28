const { ensureCityCatalog, catalogFeedUrl, catalogBaseUrl } = require('./cityCatalogService');

function graph(overrides = {}) {
  return {
    listBusinessCatalogs: async () => [],
    createBusinessCatalog: async () => ({ id: 'cat-new' }),
    listCatalogFeeds: async () => [],
    createCatalogFeed: async () => ({ id: 'feed-1' }),
    listWabaCatalogs: async () => [],
    connectWabaCatalog: async () => ({ success: true }),
    ...overrides
  };
}

test('arma la URL pública del CSV de la ciudad', () => {
  expect(catalogFeedUrl('https://api.ejemplo.mx/', 'MAZATLAN')).toBe(
    'https://api.ejemplo.mx/catalogo/MAZATLAN/catalogo.csv'
  );
});

test('si no hay BASE_URL, usa PUBLIC_BASE_URL para el feed', () => {
  const previous = {
    BASE_URL: process.env.BASE_URL,
    IMAGE_BASE_URL: process.env.IMAGE_BASE_URL,
    PUBLIC_URL: process.env.PUBLIC_URL,
    PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL
  };
  delete process.env.BASE_URL;
  delete process.env.IMAGE_BASE_URL;
  delete process.env.PUBLIC_URL;
  process.env.PUBLIC_BASE_URL = 'https://qa.ejemplo.mx';
  const { catalogBaseUrl } = require('./cityCatalogService');
  expect(catalogBaseUrl()).toBe('https://qa.ejemplo.mx');
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('crea el catálogo de la ciudad, el feed y lo conecta a la WABA', async () => {
  const createBusinessCatalog = jest.fn(async () => ({ id: 'cat-mzt' }));
  const createCatalogFeed = jest.fn(async () => ({ id: 'feed-mzt' }));
  const connectWabaCatalog = jest.fn(async () => ({ success: true }));

  const result = await ensureCityCatalog({
    graph: graph({ createBusinessCatalog, createCatalogFeed, connectWabaCatalog }),
    token: 'tok',
    businessId: 'biz-1',
    wabaId: 'waba-1',
    city: { slug: 'MAZATLAN', nombre: 'Mazatlan' },
    baseUrl: 'https://api.ejemplo.mx'
  });

  expect(result).toEqual({
    catalogId: 'cat-mzt',
    feedUrl: 'https://api.ejemplo.mx/catalogo/MAZATLAN/catalogo.csv',
    error: null
  });
  expect(createBusinessCatalog).toHaveBeenCalledWith('biz-1', 'tok', {
    name: 'MiauMiau MAZATLAN',
    vertical: 'commerce'
  });
  expect(createCatalogFeed).toHaveBeenCalledWith('cat-mzt', 'tok', {
    name: 'Feed MAZATLAN',
    url: 'https://api.ejemplo.mx/catalogo/MAZATLAN/catalogo.csv'
  });
  expect(connectWabaCatalog).toHaveBeenCalledWith('waba-1', 'cat-mzt', 'tok');
});

test('reutiliza el catálogo y el feed si ya existen', async () => {
  const createBusinessCatalog = jest.fn();
  const createCatalogFeed = jest.fn();
  const connectWabaCatalog = jest.fn(async () => ({ success: true }));

  const result = await ensureCityCatalog({
    graph: graph({
      listBusinessCatalogs: async () => [{ id: 'cat-old', name: 'MiauMiau MAZATLAN' }],
      listCatalogFeeds: async () => [{
        id: 'feed-old',
        schedule: { url: 'https://api.ejemplo.mx/catalogo/MAZATLAN/catalogo.csv' }
      }],
      createBusinessCatalog,
      createCatalogFeed,
      connectWabaCatalog
    }),
    token: 'tok',
    businessId: 'biz-1',
    wabaId: 'waba-1',
    city: { slug: 'MAZATLAN' },
    baseUrl: 'https://api.ejemplo.mx'
  });

  expect(result.catalogId).toBe('cat-old');
  expect(result.error).toBeNull();
  expect(createBusinessCatalog).not.toHaveBeenCalled();
  expect(createCatalogFeed).not.toHaveBeenCalled();
  expect(connectWabaCatalog).toHaveBeenCalledWith('waba-1', 'cat-old', 'tok');
});

test('no reemplaza un catálogo distinto que ya está conectado a la WABA', async () => {
  const connectWabaCatalog = jest.fn();
  const result = await ensureCityCatalog({
    graph: graph({
      listBusinessCatalogs: async () => [{ id: 'cat-mzt', name: 'MiauMiau MAZATLAN' }],
      listWabaCatalogs: async () => [{ id: 'cat-otro', name: 'Otro' }],
      connectWabaCatalog
    }),
    token: 'tok',
    businessId: 'biz-1',
    wabaId: 'waba-1',
    city: { slug: 'MAZATLAN' },
    baseUrl: 'https://api.ejemplo.mx'
  });

  expect(result.catalogId).toBeNull();
  expect(result.error).toMatch(/otro catálogo/i);
  expect(connectWabaCatalog).not.toHaveBeenCalled();
});

test('si la ciudad no tiene slug, no llama a Meta', async () => {
  const listBusinessCatalogs = jest.fn();
  const result = await ensureCityCatalog({
    graph: graph({ listBusinessCatalogs }),
    token: 'tok',
    businessId: 'biz-1',
    wabaId: 'waba-1',
    city: { slug: '' },
    baseUrl: 'https://api.ejemplo.mx'
  });
  expect(result.catalogId).toBeNull();
  expect(result.error).toMatch(/slug/i);
  expect(listBusinessCatalogs).not.toHaveBeenCalled();
});
