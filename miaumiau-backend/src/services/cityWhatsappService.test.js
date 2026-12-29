const { memoryRepo, issueCityProfile, completeEmbeddedSignup, regenerateCityInvite, disconnectCityWhatsapp, resolveWhatsAppAccessToken, backfillProfiles, syncConnectedCityCatalogs } = require('./cityWhatsappService');
const { hashInviteToken } = require('./cityWhatsappInvite');
const { encryptCredentialsPayload } = require('../utils/credentialsCrypto');

beforeEach(() => {
  process.env.CREDENTIALS_ENCRYPTION_KEY = 'llave-de-prueba';
  process.env.WHATSAPP_API_TOKEN = 'tok-admin';
});

function graph(overrides = {}) {
  return {
    exchangeEmbeddedSignupCode: async () => ({ accessToken: 'tok-ciudad' }),
    subscribeWabaApp: async () => ({}),
    ensurePlatformCanManageWaba: async () => ({ skipped: true }),
    listWabaPhoneNumbers: async () => [{ id: 'phone-1', display_phone_number: '+52 618 111 1111' }],
    getPhoneNumberDetails: async () => ({
      id: 'phone-1',
      display_phone_number: '+52 618 111 1111',
      is_on_biz_app: true,
      platform_type: 'CLOUD_API'
    }),
    initiateCoexistenceSync: async () => ({}),
    unsubscribeWabaApp: async () => ({}),
    listBusinessCatalogs: async () => [],
    createBusinessCatalog: async () => ({ id: 'cat-test' }),
    listCatalogFeeds: async () => [],
    createCatalogFeed: async () => ({ id: 'feed-test' }),
    listWabaCatalogs: async () => [],
    connectWabaCatalog: async () => ({ success: true }),
    ...overrides
  };
}

function findCity(cityId) {
  return Promise.resolve({ id: cityId, nombre: 'Ciudad', slug: 'CIUDAD' });
}

test('al conectar el número guarda el catálogo de la ciudad', async () => {
  process.env.BASE_URL = 'https://api.ejemplo.mx';
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 6 });
  const connectWabaCatalog = jest.fn(async () => ({ success: true }));
  const result = await completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph({
      listBusinessCatalogs: async () => [],
      createBusinessCatalog: async () => ({ id: 'cat-6' }),
      listCatalogFeeds: async () => [],
      createCatalogFeed: async () => ({ id: 'feed-6' }),
      listWabaCatalogs: async () => [],
      connectWabaCatalog
    }),
    findCity: async () => ({ id: 6, nombre: 'Mazatlan', slug: 'MAZATLAN' }),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-6',
    phoneNumberId: 'phone-1',
    businessId: 'biz-1',
    event: 'FINISH'
  });
  expect(result.profile.phone_number_id).toBe('phone-1');
  expect(result.profile.catalog_id).toBe('cat-6');
  expect(result.profile.catalog_sync_error).toBeNull();
  expect(connectWabaCatalog).toHaveBeenCalledWith('waba-6', 'cat-6', 'tok-admin');
});

test('si falta el token de admin, el número queda conectado y el catálogo no se crea', async () => {
  process.env.BASE_URL = 'https://api.ejemplo.mx';
  delete process.env.WHATSAPP_API_TOKEN;
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 6 });
  const connectWabaCatalog = jest.fn(async () => ({ success: true }));
  const result = await completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph({ connectWabaCatalog }),
    findCity: async () => ({ id: 6, nombre: 'Mazatlan', slug: 'MAZATLAN' }),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-6',
    phoneNumberId: 'phone-1',
    businessId: 'biz-1',
    event: 'FINISH'
  });
  expect(result.profile.phone_number_id).toBe('phone-1');
  expect(result.profile.catalog_id).toBeNull();
  expect(result.profile.catalog_sync_error).toBe('Falta WHATSAPP_API_TOKEN para crear el catálogo.');
  expect(connectWabaCatalog).not.toHaveBeenCalled();
});

test('si el catálogo falla, el número queda conectado y el error se guarda', async () => {
  process.env.BASE_URL = 'https://api.ejemplo.mx';
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 6 });
  const result = await completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph({
      listWabaCatalogs: async () => { throw new Error('sin permiso de catálogo'); }
    }),
    findCity: async () => ({ id: 6, nombre: 'Mazatlan', slug: 'MAZATLAN' }),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-6',
    phoneNumberId: 'phone-1',
    businessId: 'biz-1',
    event: 'FINISH'
  });
  expect(result.profile.phone_number_id).toBe('phone-1');
  expect(result.profile.catalog_id).toBeNull();
  expect(result.profile.catalog_sync_error).toBe('sin permiso de catálogo');
});

test('el alta deja un perfil pendiente y el signup guarda el número', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 7 });
  const result = await completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph(),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-1',
    phoneNumberId: 'phone-1',
    businessId: 'biz-1',
    event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
  });
  expect(result.profile.phone_number_id).toBe('phone-1');
  expect(result.profile.access_token_encrypted).not.toContain('tok-ciudad');
  expect(result.coexistenceEnabled).toBe(true);
  expect(result.profile.coexistence_sync_error).toBeNull();
});

test('un número repetido no pisa la otra ciudad', async () => {
  const repo = memoryRepo();
  await issueCityProfile({ repo, cityId: 1 });
  const second = await issueCityProfile({ repo, cityId: 2 });
  await repo.update((await repo.findByCityId(1)).id, { phone_number_id: 'phone-1', access_token_encrypted: 'x' });
  const subscribe = jest.fn(async () => ({}));
  const manage = jest.fn(async () => ({ skipped: true }));
  const sync = jest.fn(async () => ({}));
  await expect(completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph({
      subscribeWabaApp: subscribe,
      ensurePlatformCanManageWaba: manage,
      initiateCoexistenceSync: sync
    }),
    token: second.invite.token,
    code: 'code-1',
    wabaId: 'waba-2',
    phoneNumberId: 'phone-1',
    event: 'FINISH'
  })).rejects.toMatchObject({ status: 409 });
  expect(subscribe).not.toHaveBeenCalled();
  expect(manage).not.toHaveBeenCalled();
  expect(sync).not.toHaveBeenCalled();
  expect((await repo.findByCityId(2)).phone_number_id).toBeNull();
});

test('si la sync falla, la conexión queda y el error se guarda', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 3 });
  const result = await completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph({
      listWabaPhoneNumbers: async () => [{ id: 'phone-3', display_phone_number: '+52 618 333 3333' }],
      getPhoneNumberDetails: async () => ({
        id: 'phone-3',
        display_phone_number: '+52 618 333 3333',
        is_on_biz_app: true,
        platform_type: 'CLOUD_API'
      }),
      initiateCoexistenceSync: async () => { throw new Error('sync caída'); }
    }),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-3',
    phoneNumberId: 'phone-3',
    event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
  });
  expect(result.profile.phone_number_id).toBe('phone-3');
  expect(result.profile.coexistence_sync_error).toBe('sync caída');
});

test('regenerar conectada es 409 y desconectar entrega otro link', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 4 });
  await completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph(),
    token: issued.invite.token,
    code: 'c',
    wabaId: 'w',
    phoneNumberId: 'phone-4',
    event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
  });
  await expect(regenerateCityInvite({ repo, cityId: 4 })).rejects.toMatchObject({ status: 409 });
  const disconnected = await disconnectCityWhatsapp({ repo, graph: graph(), cityId: 4 });
  expect(disconnected.profile.phone_number_id).toBeNull();
  expect(disconnected.invite.token).not.toBe(issued.invite.token);
  expect(hashInviteToken(disconnected.invite.token)).toBe(disconnected.profile.invite_token_hash);
  await expect(disconnectCityWhatsapp({ repo, graph: graph(), cityId: 4 })).rejects.toMatchObject({ status: 404 });
});

test('el token de envío sale de la ciudad o del global', () => {
  expect(resolveWhatsAppAccessToken({
    phoneNumberId: 'phone-9',
    profile: { phone_number_id: 'phone-9', access_token_encrypted: null },
    globalToken: 'global'
  })).toEqual({ token: '', source: 'city-unreadable' });
  expect(resolveWhatsAppAccessToken({
    phoneNumberId: 'otro',
    profile: null,
    globalToken: 'global'
  })).toEqual({ token: 'global', source: 'global' });
});

test('token cifrado inválido devuelve city-unreadable sin usar el global', () => {
  expect(resolveWhatsAppAccessToken({
    phoneNumberId: 'phone-9',
    profile: { phone_number_id: 'phone-9', access_token_encrypted: 'basura' },
    globalToken: 'global'
  })).toEqual({ token: '', source: 'city-unreadable' });
});

test('la migración crea un perfil por ciudad que no tiene', () => {
  const rows = backfillProfiles({ cityIds: [1, 2, 2], existingCityIds: [2], now: Date.parse('2026-10-29T00:00:00Z') });
  expect(rows.map((row) => row.city_id)).toEqual([1]);
  expect(rows[0].phone_number_id).toBeNull();
  expect(rows[0].invite_token_hash).toHaveLength(64);
});

test('desconectar limpia el perfil aunque el token guardado sea inválido', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 10 });
  const profile = await repo.update((await repo.findByCityId(10)).id, {
    phone_number_id: 'phone-10',
    waba_id: 'waba-10',
    access_token_encrypted: 'basura'
  });
  const unsub = jest.fn();
  const disconnected = await disconnectCityWhatsapp({
    repo,
    findCity,
    graph: graph({ unsubscribeWabaApp: unsub }),
    cityId: 10
  });
  expect(unsub).not.toHaveBeenCalled();
  expect(disconnected.profile.phone_number_id).toBeNull();
  expect(disconnected.invite.token).toBeTruthy();
  expect(disconnected.profile.invite_token_hash).toBe(hashInviteToken(disconnected.invite.token));
});

test('un duplicate en la base devuelve 409 y no cambia el perfil', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 11 });
  const originalUpdate = repo.update.bind(repo);
  repo.update = async (id, patch) => {
    if (patch.phone_number_id) throw new Error('Duplicate entry for phone_number_id');
    return originalUpdate(id, patch);
  };
  await expect(completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph(),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-11',
    phoneNumberId: 'phone-11',
    event: 'FINISH'
  })).rejects.toMatchObject({ status: 409 });
  expect((await repo.findByCityId(11)).phone_number_id).toBeNull();
});

test('si el número pedido no está en la lista, se resuelve con getPhoneNumberDetails', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 13 });
  const details = jest.fn(async () => ({
    id: 'phone-3',
    display_phone_number: '+52 3',
    is_on_biz_app: false,
    platform_type: 'CLOUD_API'
  }));
  const result = await completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph({
      listWabaPhoneNumbers: async () => [{ id: 'phone-1', display_phone_number: '+52 1' }],
      getPhoneNumberDetails: details
    }),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-13',
    phoneNumberId: 'phone-3',
    event: 'FINISH'
  });
  expect(details).toHaveBeenCalledWith('phone-3', 'tok-ciudad');
  expect(result.profile.phone_number_id).toBe('phone-3');
});

test('si getPhoneNumberDetails falla al resolver el número pedido, el perfil no cambia', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 14 });
  await expect(completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph({
      listWabaPhoneNumbers: async () => [{ id: 'phone-1', display_phone_number: '+52 1' }],
      getPhoneNumberDetails: async () => { throw new Error('no está'); }
    }),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-14',
    phoneNumberId: 'phone-missing',
    event: 'FINISH'
  })).rejects.toThrow('no está');
  expect((await repo.findByCityId(14)).phone_number_id).toBeNull();
});

test('SequelizeUniqueConstraintError en update devuelve 409 y no cambia el perfil', async () => {
  const repo = memoryRepo();
  const issued = await issueCityProfile({ repo, cityId: 12 });
  const originalUpdate = repo.update.bind(repo);
  repo.update = async (id, patch) => {
    if (patch.phone_number_id) {
      throw {
        name: 'SequelizeUniqueConstraintError',
        message: 'Validation error',
        original: { code: 'ER_DUP_ENTRY' }
      };
    }
    return originalUpdate(id, patch);
  };
  await expect(completeEmbeddedSignup({
    repo,
    findCity,
    graph: graph(),
    token: issued.invite.token,
    code: 'code-1',
    wabaId: 'waba-12',
    phoneNumberId: 'phone-12',
    event: 'FINISH'
  })).rejects.toMatchObject({ status: 409 });
  expect((await repo.findByCityId(12)).phone_number_id).toBeNull();
});

function connectedProfile(cityId, overrides = {}) {
  return {
    id: cityId,
    city_id: cityId,
    phone_number_id: `phone-${cityId}`,
    waba_id: `waba-${cityId}`,
    business_id: `biz-${cityId}`,
    access_token_encrypted: encryptCredentialsPayload({ accessToken: `tok-${cityId}` }),
    catalog_id: null,
    catalog_sync_error: null,
    ...overrides
  };
}

test('sincroniza el catálogo de una ciudad que ya tiene número conectado', async () => {
  process.env.BASE_URL = 'https://api.ejemplo.mx';
  const repo = memoryRepo([connectedProfile(6)]);
  const connectWabaCatalog = jest.fn(async () => ({ success: true }));

  const result = await syncConnectedCityCatalogs({
    repo,
    graph: graph({
      createBusinessCatalog: async () => ({ id: 'cat-6' }),
      connectWabaCatalog
    }),
    findCity: async (cityId) => ({ id: cityId, nombre: 'Mazatlan', slug: 'MAZATLAN' })
  });

  expect(result).toEqual([
    { cityId: 6, cityName: 'Mazatlan', status: 'connected', catalogId: 'cat-6', error: null }
  ]);
  expect(connectWabaCatalog).toHaveBeenCalledWith('waba-6', 'cat-6', 'tok-admin');
  expect((await repo.findByCityId(6)).catalog_id).toBe('cat-6');
  expect((await repo.findByCityId(6)).catalog_sync_error).toBeNull();
});

test('si falta el token de admin, la sincronización guarda el error y no toca Meta', async () => {
  process.env.BASE_URL = 'https://api.ejemplo.mx';
  delete process.env.WHATSAPP_API_TOKEN;
  const repo = memoryRepo([connectedProfile(6)]);
  const listWabaCatalogs = jest.fn();

  const result = await syncConnectedCityCatalogs({
    repo,
    graph: graph({ listWabaCatalogs }),
    findCity: async (cityId) => ({ id: cityId, nombre: 'Mazatlan', slug: 'MAZATLAN' })
  });

  expect(result).toEqual([
    { cityId: 6, cityName: 'Mazatlan', status: 'error', catalogId: null, error: 'Falta WHATSAPP_API_TOKEN para crear el catálogo.' }
  ]);
  expect(listWabaCatalogs).not.toHaveBeenCalled();
  expect((await repo.findByCityId(6)).phone_number_id).toBe('phone-6');
});

test('omite una ciudad que todavía no tiene número conectado', async () => {
  const repo = memoryRepo();
  await issueCityProfile({ repo, cityId: 8 });
  const listWabaCatalogs = jest.fn();

  const result = await syncConnectedCityCatalogs({
    repo,
    graph: graph({ listWabaCatalogs }),
    findCity: async (cityId) => ({ id: cityId, nombre: 'Durango', slug: 'DURANGO' })
  });

  expect(result).toEqual([
    { cityId: 8, cityName: 'Durango', status: 'skipped', catalogId: null, error: null }
  ]);
  expect(listWabaCatalogs).not.toHaveBeenCalled();
});

test('si una ciudad falla, guarda el error y sigue con la siguiente', async () => {
  process.env.BASE_URL = 'https://api.ejemplo.mx';
  const repo = memoryRepo([
    connectedProfile(6),
    connectedProfile(7)
  ]);

  const result = await syncConnectedCityCatalogs({
    repo,
    graph: graph({
      listWabaCatalogs: async (wabaId) => {
        if (wabaId === 'waba-6') throw new Error('Meta no respondió');
        return [];
      },
      createBusinessCatalog: async (_businessId, _token, body) => ({ id: body.name === 'MiauMiau CULIACAN' ? 'cat-7' : 'cat-x' })
    }),
    findCity: async (cityId) => ({
      id: cityId,
      nombre: cityId === 6 ? 'Mazatlan' : 'Culiacan',
      slug: cityId === 6 ? 'MAZATLAN' : 'CULIACAN'
    })
  });

  expect(result).toEqual([
    { cityId: 6, cityName: 'Mazatlan', status: 'error', catalogId: null, error: 'Meta no respondió' },
    { cityId: 7, cityName: 'Culiacan', status: 'connected', catalogId: 'cat-7', error: null }
  ]);
  expect((await repo.findByCityId(6)).catalog_sync_error).toBe('Meta no respondió');
  expect((await repo.findByCityId(7)).catalog_id).toBe('cat-7');
});

test('no reemplaza un catálogo distinto ya conectado al sincronizar', async () => {
  process.env.BASE_URL = 'https://api.ejemplo.mx';
  const repo = memoryRepo([connectedProfile(6)]);
  const connectWabaCatalog = jest.fn();

  const result = await syncConnectedCityCatalogs({
    repo,
    graph: graph({
      listBusinessCatalogs: async () => [{ id: 'cat-mzt', name: 'MiauMiau MAZATLAN' }],
      listWabaCatalogs: async () => [{ id: 'cat-otro', name: 'Otro' }],
      connectWabaCatalog
    }),
    findCity: async (cityId) => ({ id: cityId, slug: 'MAZATLAN' })
  });

  expect(result[0].status).toBe('error');
  expect(result[0].error).toMatch(/otro catálogo/i);
  expect(connectWabaCatalog).not.toHaveBeenCalled();
  expect((await repo.findByCityId(6)).catalog_id).toBeNull();
});
