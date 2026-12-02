import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { loadContentData } from './content-data.mjs';
import { canonicalUrl } from './seo-config.mjs';

const OUTPUT_PATH = fileURLToPath(new URL('../public/sitemap.xml', import.meta.url));
const DISH_DATA_PATH = fileURLToPath(new URL('../.dish-seo-data.json', import.meta.url));
// Read-only pagination. This script never inserts, updates, or deletes rows.
// Keep each database read within the requested 50-record limit.
const BATCH_SIZE = 50;

// The sitemap only advertises indexable canonical pages. Language-prefixed
// routes are intentionally noindex and must never appear here (including as
// hreflang alternates).
const EXPECTED_ORIGIN = 'https://healthfingerprint.com';
const LANGUAGE_PREFIXES = new Set(['en', 'ar', 'fr', 'es', 'de', 'tr', 'hi']);
// GSC-reported stale/orphan URLs are kept out until their underlying content
// is either restored or redirected to a live recipe.
const EXCLUDED_DISH_IDS = new Set(['259c6782-bb61-41f9-bedb-2cbc6eaeb797']);

const assertCanonicalLoc = (loc) => {
  const url = new URL(loc);
  if (url.origin !== EXPECTED_ORIGIN) {
    throw new Error(`Non-canonical sitemap origin: ${loc}`);
  }
  if (!url.pathname.endsWith('/')) {
    throw new Error(`Sitemap URL is not slash-terminated: ${loc}`);
  }
  const [firstSegment] = url.pathname.split('/').filter(Boolean);
  if (firstSegment && LANGUAGE_PREFIXES.has(firstSegment)) {
    throw new Error(`Sitemap URL uses a noindex language prefix: ${loc}`);
  }
};

const escapeXml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll("'", '&apos;');

async function fetchAllDishes() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing Supabase env - check .env and .env.local');
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const dishes = [];
  let from = 0;
  let totalFetched = 0;

  while (true) {
    const to = from + BATCH_SIZE - 1;
    const { data, error } = await supabase
      .from('dishes')
      .select('id,name_en,cal_100,protein,carbs,fat')
      .order('id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`Supabase error at range ${from}-${to}: ${error.message}`);
    }

    const batch = data ?? [];
    if (batch.length === 0) {
      console.log(`No more dishes at offset ${from}. Stopping.`);
      break;
    }

    dishes.push(...batch);
    totalFetched += batch.length;
    console.log(`Fetched ${batch.length} dishes (total: ${totalFetched})...`);

    if (batch.length < BATCH_SIZE) {
      console.log(`Final batch smaller than ${BATCH_SIZE}. Stopping.`);
      break;
    }

    from += BATCH_SIZE;
  }

  return dishes;
}

const readKnownDishIds = async () => {
  try {
    const rows = JSON.parse(await readFile(DISH_DATA_PATH, 'utf8'));
    return new Set(
      (Array.isArray(rows) ? rows : [])
        .map((row) => String(row?.id ?? ''))
        .filter(Boolean),
    );
  } catch {
    // On a clean checkout the sidecar does not exist yet; Supabase is the
    // source of truth, so no dish is treated as an orphan in that case.
    return null;
  }
};

const urlEntry = (loc, changefreq, priority) =>
  [
    '  <url>',
    `    <loc>${escapeXml(loc)}</loc>`,
    `    <changefreq>${changefreq}</changefreq>`,
    `    <priority>${priority.toFixed(1)}</priority>`,
    '  </url>',
  ].join('\n');

const buildSitemap = async () => {
  const { articles, recipes, exerciseGuides } = await loadContentData();
  const dishes = await fetchAllDishes();
  const ids = dishes.map((dish) => dish.id);

  // Only the indexable English article URL is advertised. Localized routes are
  // intentionally noindex and therefore omitted from the sitemap entirely.
  const articleEntries = articles.map((article) =>
    urlEntry(canonicalUrl(`/resources/article/${article.slug}`), 'weekly', 1.0),
  );

  // Resource pages are the primary editorial content for AdSense review.
  // Keep them at the very top of the sitemap with the highest priority.
  const resourceEntries = [
    urlEntry(canonicalUrl('/resources'), 'weekly', 1.0),
    ...articleEntries,
    ...recipes.map((recipe) => urlEntry(canonicalUrl(`/resources/recipe/${recipe.slug}`), 'weekly', 1.0)),
    ...exerciseGuides.map((guide) => urlEntry(canonicalUrl(`/resources/exercise/${guide.slug}`), 'weekly', 1.0)),
  ].join('\n');

  const staticRouteDetails = [
    ['/', 'monthly', 1.0],
    ['/meal-planner', 'monthly', 0.8],
    ['/bmi', 'monthly', 0.7],
    ['/bmr', 'monthly', 0.7],
    ['/calories', 'monthly', 0.7],
    ['/body-fat', 'monthly', 0.7],
    ['/ideal-weight', 'monthly', 0.7],
    ['/meal-plan', 'monthly', 0.7],
    ['/food-library', 'monthly', 0.7],
    ['/about', 'yearly', 0.5],
    ['/privacy', 'yearly', 0.4],
    ['/terms', 'yearly', 0.4],
    ['/contact', 'yearly', 0.4],
    ['/cookies', 'yearly', 0.3],
    ['/disclaimer', 'yearly', 0.3],
  ];
  const staticEntries = staticRouteDetails
    .map(([route, changefreq, priority]) => urlEntry(canonicalUrl(route), changefreq, priority))
    .join('\n');

  // Dish pages are intentionally de-prioritized so crawlers do not sample the
  // long-tail food database as the site's primary content. A dish is dropped
  // only when it is absent from the dish data AND has no recipe link; real
  // database dishes remain in the sitemap.
  const knownDishIds = await readKnownDishIds();
  const recipeDishIds = new Set(
    recipes.map((recipe) => String(recipe.foodLibraryDishId ?? '')).filter(Boolean),
  );
  const orphanIds = knownDishIds
    ? ids.filter((id) => !knownDishIds.has(id) && !recipeDishIds.has(id))
    : [];
  const excludedDishIds = new Set([...EXCLUDED_DISH_IDS, ...orphanIds]);
  const sitemapDishIds = ids.filter((id) => !excludedDishIds.has(id));
  const dishEntries = sitemapDishIds
    .map((id) => urlEntry(canonicalUrl(`/food-library/${id}`), 'monthly', 0.3))
    .join('\n');

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${resourceEntries}\n${staticEntries}\n${dishEntries}\n</urlset>\n`;

  for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    assertCanonicalLoc(loc);
  }

  await writeFile(OUTPUT_PATH, sitemap, 'utf8');
  // Build-time sidecar consumed by the prerenderer for dish titles and structured data.
  await writeFile(DISH_DATA_PATH, JSON.stringify(dishes), 'utf8');

  const resourceCount = 1 + articleEntries.length + recipes.length + exerciseGuides.length;
  const staticCount = staticRouteDetails.length;
  const totalCount = resourceCount + staticCount + sitemapDishIds.length;
  const gscExcludedCount = ids.filter((id) => EXCLUDED_DISH_IDS.has(id)).length;
  console.log(
    `Sitemap breakdown: static=${staticCount} resources=${resourceCount} ` +
      `dishes=${sitemapDishIds.length} total=${totalCount} at ` +
      `${path.relative(process.cwd(), OUTPUT_PATH)}`,
  );
  console.log(
    `Excluded dishes: gsc=${gscExcludedCount} orphan=${orphanIds.length} ` +
      `(kept all real database dishes; no mass UUID removal)`,
  );
};

buildSitemap().catch((err) => {
  console.error('Failed to generate sitemap:', err);
  process.exit(1);
});
