import { afterAll, describe, expect, it } from 'bun:test';
import { keywords, parseEurostatCatalog, rankByTitle, searchOwid, searchWorldBank, splitCountry } from './dataSources.ts';

const originalFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = originalFetch;
});

const reply = (body: unknown) => new Response(JSON.stringify(body));

describe('data sources', () => {
  it('drops filler words and years', () => {
    expect(keywords('What is the GDP in 2024?')).toEqual(['gdp']);
  });

  it('ranks the shortest title holding every term', () => {
    const rows = [{ title: 'GDP growth (annual %)' }, { title: 'GDP' }, { title: 'Population' }];
    expect(rankByTitle(rows, ['gdp']).map((r) => r.title)).toEqual(['GDP', 'GDP growth (annual %)']);
    expect(rankByTitle(rows, [])).toEqual([]);
  });

  it('puts headline indicators first', () => {
    const rows = [
      { id: 'SP.POP.TOTL.MA.IN', title: 'Population, male' },
      { id: 'SP.POP.TOTL', title: 'Population, total' },
    ];
    expect(rankByTitle(rows, ['population'])[0].id).toBe('SP.POP.TOTL');
  });

  it('finds the country, else the world', () => {
    const countries = [{ id: 'DEU', title: 'Germany' }];
    expect(splitCountry('population of Germany', countries).country.id).toBe('DEU');
    expect(splitCountry('population', countries).country.id).toBe('WLD');
  });

  it('parses the Eurostat catalogue once per dataset', () => {
    const line = '"    Unemployment"\t"une"\t"dataset"\t"20.11.2026"\t" "\t"1991"\t"2026"\t5';
    const rows = parseEurostatCatalog(`header\n${line}\n${line}\n"Folder"\t"f"\t"folder"`);
    expect(rows).toEqual([{ id: 'une', title: 'Unemployment', updated: '20.11.2026', range: '1991 to 2026' }]);
  });

  it('returns the latest World Bank value', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/country/DEU/')) return reply([{}, [{ value: 83491249, date: '2025' }]]);
      if (url.includes('/country?')) return reply([{}, [{ id: 'DEU', name: 'Germany' }]]);
      return reply([{}, [{ id: 'SP.POP.TOTL', name: 'Population, total' }]]);
    }) as typeof fetch;
    const [first] = await searchWorldBank('population of Germany');
    expect(first.title).toBe('Population, total: Germany');
    expect(first.snippet).toContain('83,491,249 in 2025');
  });

  it('maps Our World in Data charts', async () => {
    globalThis.fetch = (async () =>
      reply({ results: [{ title: 'Life expectancy', slug: 'life-expectancy' }] })) as unknown as typeof fetch;
    const [first] = await searchOwid('life expectancy');
    expect(first.url).toBe('https://ourworldindata.org/grapher/life-expectancy');
  });
});
