function catalogFeedUrl(baseUrl, slug) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  const citySlug = String(slug || '').trim();
  if (!base || !citySlug) return '';
  return `${base}/catalogo/${encodeURIComponent(citySlug)}/catalogo.csv`;
}

function catalogBaseUrl() {
  return String(
    process.env.BASE_URL
    || process.env.IMAGE_BASE_URL
    || process.env.PUBLIC_URL
    || process.env.PUBLIC_BASE_URL
    || ''
  ).trim();
}

function feedUrlOf(feed) {
  return String(feed?.schedule?.url || feed?.update_schedule?.url || '').trim();
}

async function ensureCityCatalog({
  graph,
  token,
  businessId,
  wabaId,
  city,
  baseUrl = catalogBaseUrl()
} = {}) {
  const slug = String(city?.slug || '').trim();
  if (!slug) return { catalogId: null, feedUrl: '', error: 'La ciudad no tiene slug para el catálogo.' };

  const feedUrl = catalogFeedUrl(baseUrl, slug);
  if (!feedUrl) return { catalogId: null, feedUrl: '', error: 'Falta BASE_URL para el feed del catálogo.' };

  const ownerBusinessId = String(businessId || '').trim();
  if (!ownerBusinessId) return { catalogId: null, feedUrl, error: 'Falta el business id de Meta para crear el catálogo.' };

  const catalogName = `MiauMiau ${slug}`;
  const connected = await graph.listWabaCatalogs(wabaId, token);
  const owned = await graph.listBusinessCatalogs(ownerBusinessId, token);
  let catalog = (owned || []).find((item) => item.name === catalogName) || null;

  if (!catalog) {
    const created = await graph.createBusinessCatalog(ownerBusinessId, token, {
      name: catalogName,
      vertical: 'commerce'
    });
    catalog = { id: String(created.id), name: catalogName };
  }

  const connectedOther = (connected || []).find((item) => String(item.id) !== String(catalog.id));
  if (connectedOther) {
    return {
      catalogId: null,
      feedUrl,
      error: 'La cuenta de WhatsApp ya tiene otro catálogo conectado.'
    };
  }

  const feeds = await graph.listCatalogFeeds(catalog.id, token);
  const hasFeed = (feeds || []).some((feed) => feedUrlOf(feed) === feedUrl);
  if (!hasFeed) {
    await graph.createCatalogFeed(catalog.id, token, {
      name: `Feed ${slug}`,
      url: feedUrl
    });
  }

  const alreadyConnected = (connected || []).some((item) => String(item.id) === String(catalog.id));
  if (!alreadyConnected) {
    await graph.connectWabaCatalog(wabaId, catalog.id, token);
  }

  return { catalogId: String(catalog.id), feedUrl, error: null };
}

module.exports = { ensureCityCatalog, catalogFeedUrl, catalogBaseUrl };
