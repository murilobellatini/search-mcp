import type { AdapterDescriptor, SearchResultItem } from '../shared/types.ts';
import { fetchJsonWithTimeout, fetchTextWithTimeout, SOURCE_TIMEOUT_MS } from './fetchUtil.ts';

const MAX_DATA_RESULTS = 3;
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
const WORLD_BANK = 'https://api.worldbank.org/v2';
const WORLD_BANK_INDICATORS = `${WORLD_BANK}/indicator?source=2&format=json&per_page=2000`;
const EUROSTAT_CATALOG = 'https://ec.europa.eu/eurostat/api/dissemination/catalogue/toc/txt?lang=en';

const STOP_WORDS = new Set(
  'a an and are by data for from how in is it many much of on per statistics stats the to total was what which with year latest'.split(' ')
);

/** Headline indicators users usually mean, listed before narrower variants. */
const HEADLINE_IDS = [
  'SP.POP.TOTL',
  'NY.GDP.MKTP.CD',
  'NY.GDP.PCAP.CD',
  'SP.DYN.LE00.IN',
  'SL.UEM.TOTL.ZS',
  'FP.CPI.TOTL.ZG',
  'EN.GHG.CO2.MT.CE.AR5',
];

/** Lower-case words of a query or title, without filler words. */
export function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w) && !/^\d{4}$/.test(w));
}

/** Entries holding every term: headline ids, then titles starting with a term, then shortest. */
export function rankByTitle<T extends { id?: string; title: string }>(entries: T[], terms: string[]): T[] {
  if (terms.length === 0) return [];
  const score = (e: T) => {
    if (HEADLINE_IDS.includes(e.id ?? '')) return 0;
    const first = keywords(e.title)[0] ?? '';
    return terms.some((t) => first.startsWith(t)) ? 1 : 2;
  };
  return entries
    .filter((e) => {
      const words = keywords(e.title);
      return terms.every((t) => words.some((w) => w.startsWith(t)));
    })
    .sort((a, b) => score(a) - score(b) || a.title.length - b.title.length)
    .slice(0, MAX_DATA_RESULTS);
}

/** Keep a downloaded catalogue in memory for a day; failed loads are retried. */
function daily<T>(load: () => Promise<T>): () => Promise<T> {
  let value: Promise<T> | null = null;
  let loadedAt = 0;
  return () => {
    if (!value || Date.now() - loadedAt > CATALOG_TTL_MS) {
      loadedAt = Date.now();
      value = load().catch((err) => {
        value = null;
        throw err;
      });
    }
    return value;
  };
}

interface Titled {
  id: string;
  title: string;
}

const loadIndicators = daily(async (): Promise<Titled[]> => {
  const data = (await fetchJsonWithTimeout(WORLD_BANK_INDICATORS)) as [
    unknown,
    Array<{ id: string; name: string }>?,
  ];
  if (!data[1]) throw new Error('World Bank indicator list missing');
  return data[1].map((row) => ({ id: row.id, title: row.name }));
});

const loadCountries = daily(async (): Promise<Titled[]> => {
  const data = (await fetchJsonWithTimeout(`${WORLD_BANK}/country?format=json&per_page=400`)) as [
    unknown,
    Array<{ id: string; name: string }>?,
  ];
  if (!data[1]) throw new Error('World Bank country list missing');
  return data[1].map((row) => ({ id: row.id, title: row.name.trim() }));
});

/** Find a country name in the query (longest match); defaults to the world. */
export function splitCountry(query: string, countries: Titled[]): { country: Titled; rest: string } {
  const padded = ` ${query.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const found = [...countries]
    .sort((a, b) => b.title.length - a.title.length)
    .find((c) => padded.includes(` ${c.title.toLowerCase()} `));
  if (!found) return { country: { id: 'WLD', title: 'World' }, rest: padded };
  return { country: found, rest: padded.replace(` ${found.title.toLowerCase()} `, ' ') };
}

async function latestValue(indicator: Titled, country: Titled): Promise<SearchResultItem | null> {
  const url = `${WORLD_BANK}/country/${country.id}/indicator/${indicator.id}?format=json&mrnev=1`;
  const data = (await fetchJsonWithTimeout(url)) as [
    unknown,
    Array<{ value: number | null; date: string }>?,
  ];
  const row = data[1]?.[0];
  if (!row || row.value === null) return null;
  return {
    source: 'worldbank',
    title: `${indicator.title}: ${country.title}`,
    url: `https://data.worldbank.org/indicator/${indicator.id}?locations=${country.id}`,
    snippet: `${row.value.toLocaleString('en-US', { maximumFractionDigits: 2 })} in ${row.date} (World Bank, CC BY 4.0)`,
    date: row.date,
  };
}

/** Latest World Bank figures for the indicators matching the query. */
export async function searchWorldBank(query: string): Promise<SearchResultItem[]> {
  const [indicators, countries] = await Promise.all([loadIndicators(), loadCountries()]);
  const { country, rest } = splitCountry(query, countries);
  const matches = rankByTitle(
    indicators,
    keywords(rest).filter((w) => w !== 'rate')
  );
  const values = await Promise.all(matches.map((m) => latestValue(m, country)));
  return values.filter((v): v is SearchResultItem => v !== null);
}

interface Dataset extends Titled {
  updated: string;
  range: string;
}

/** Parse Eurostat's tab-separated table of contents into unique datasets. */
export function parseEurostatCatalog(text: string): Dataset[] {
  const found = new Map<string, Dataset>();
  for (const line of text.split('\n')) {
    const cells = line.split('\t').map((c) => c.replace(/^"|"\r?$/g, '').trim());
    const [title, id, type, updated, , start, end] = cells;
    if (type !== 'dataset' && type !== 'table') continue;
    found.set(id, { id, title, updated, range: `${start} to ${end}` });
  }
  return [...found.values()];
}

const loadEurostat = daily(async () =>
  parseEurostatCatalog(await fetchTextWithTimeout(EUROSTAT_CATALOG, { Accept: 'text/plain' }))
);

/** Eurostat datasets whose title matches the query (country names are ignored). */
export async function searchEurostat(query: string): Promise<SearchResultItem[]> {
  const [datasets, countries] = await Promise.all([loadEurostat(), loadCountries()]);
  const terms = keywords(splitCountry(query, countries).rest);
  return rankByTitle(datasets, terms).map((d) => ({
    source: 'eurostat',
    title: `${d.title} (${d.id})`,
    url: `https://ec.europa.eu/eurostat/databrowser/view/${encodeURIComponent(d.id)}/default/table?lang=en`,
    snippet: `Eurostat dataset, covers ${d.range}. Source: Eurostat.`,
    date: d.updated.split('.').reverse().join('-') || null,
  }));
}

/** Our World in Data charts for the query. */
export async function searchOwid(query: string): Promise<SearchResultItem[]> {
  const url = `https://ourworldindata.org/api/search?q=${encodeURIComponent(query)}&hitsPerPage=${MAX_DATA_RESULTS}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    results?: Array<{ title?: string; slug?: string; url?: string; subtitle?: string }>;
  };
  return (data.results ?? []).slice(0, MAX_DATA_RESULTS).flatMap((row) => {
    const link = row.url?.startsWith('https://ourworldindata.org/')
      ? row.url
      : row.slug && `https://ourworldindata.org/grapher/${encodeURIComponent(row.slug)}`;
    if (!row.title || !link) return [];
    return [
      {
        source: 'owid' as const,
        title: row.title,
        url: link,
        snippet: (row.subtitle || 'Our World in Data chart.').slice(0, 280),
        date: null,
      },
    ];
  });
}

const descriptor = (
  id: AdapterDescriptor['id'],
  name: string,
  endpointTemplate: string,
  licenseNote: string
): AdapterDescriptor => ({
  id,
  name,
  category: 'data',
  endpointTemplate,
  requiresUserAgent: false,
  licenseNote,
  configured: true,
  timeoutMs: SOURCE_TIMEOUT_MS,
});

export const DATA_ADAPTERS: AdapterDescriptor[] = [
  descriptor('worldbank', 'World Bank Indicators', WORLD_BANK_INDICATORS, 'CC BY 4.0 · Attribute the World Bank'),
  descriptor('eurostat', 'Eurostat Dataset Catalogue', EUROSTAT_CATALOG, 'Reuse allowed with source attribution'),
  descriptor(
    'owid',
    'Our World in Data Search',
    'https://ourworldindata.org/api/search?q={q}',
    'CC BY 4.0 · Third-party data keeps its own licence'
  ),
];
