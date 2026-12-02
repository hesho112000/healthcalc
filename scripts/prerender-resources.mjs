import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadContentData } from './content-data.mjs';
import {
  LOCALIZED_LANGUAGES,
  SITE_BASE,
  canonicalUrl,
  hasTranslation,
  localizedText,
} from './seo-config.mjs';

const DIST_DIR = fileURLToPath(new URL('../dist/', import.meta.url));
const SHELL_PATH = path.join(DIST_DIR, 'index.html');
const SITEMAP_PATH = fileURLToPath(new URL('../public/sitemap.xml', import.meta.url));
const DISH_DATA_PATH = fileURLToPath(new URL('../.dish-seo-data.json', import.meta.url));
const SEO_GUIDE_PATH = fileURLToPath(new URL('../src/i18n/calculatorSeoGuide.json', import.meta.url));
const SEO_FOODS_PATH = fileURLToPath(new URL('../src/data/calculatorSeoFoods.json', import.meta.url));
const LOCALIZED_ROUTE = /^\/(?:en|ar|fr|es|de|tr|hi)(\/|$)/;

const PAGE_STYLE =
  'max-width:860px;margin:0 auto;padding:48px 20px 72px;box-sizing:border-box;font-family:Inter,\'Inter Fallback\',system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#374151;line-height:1.75;';
const H1_STYLE = 'font-family:inherit;font-size:2rem;line-height:1.2;color:#0F4C3A;margin:0 0 16px;font-weight:800;';
const LANDING_H1_STYLE = 'font-family:inherit;font-size:32px;line-height:1.2;color:#065F46;margin:0 0 16px;font-weight:800;';
const H2_STYLE = 'font-family:inherit;font-size:1.35rem;line-height:1.3;color:#0F4C3A;margin:32px 0 12px;font-weight:800;';
const LINK_STYLE = 'color:#0F4C3A;text-decoration:underline;text-underline-offset:2px;';
const LIST_STYLE = 'padding-left:1.25rem;margin:12px 0 20px;';
const MUTED_STYLE = 'color:#4B5563;font-size:.95rem;';
const NAV_STYLE = 'font-size:.9rem;color:#6B7A75;margin-bottom:24px;';
const H3_STYLE = 'font-family:inherit;font-size:1.05rem;line-height:1.4;color:#065F46;margin:10px 0 0;font-weight:700;';
const FOOD_IMAGE_STYLE = 'display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:14px;background:#F1F5F9;';
const FOOTER_LINK_STYLE = 'color:rgba(255,255,255,.9);text-decoration:none;';

const escapeHtml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const escapeAttr = (value) => escapeHtml(value).replaceAll('\n', ' ');

const localizedList = (value, lang) => (Array.isArray(value?.[lang]) ? value[lang] : value?.en ?? []);

const renderInline = (value) =>
  escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" style="' + LINK_STYLE + '">$1</a>');

const markdownToHtml = (markdown) => {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const out = [];
  let listType = null;

  const closeList = () => {
    if (!listType) return;
    out.push(`</${listType}>`);
    listType = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }

    const h2 = line.match(/^##\s+(.*)$/);
    if (h2) {
      closeList();
      out.push(`<h2 style="${H2_STYLE}">${renderInline(h2[1])}</h2>`);
      continue;
    }

    const h3 = line.match(/^###\s+(.*)$/);
    if (h3) {
      closeList();
      out.push(`<h3 style="font-size:1.1rem;color:#0F4C3A;margin:24px 0 10px;font-weight:800;">${renderInline(h3[1])}</h3>`);
      continue;
    }

    const unordered = line.match(/^[-*]\s+(.*)$/);
    if (unordered) {
      if (listType !== 'ul') {
        closeList();
        out.push(`<ul style="${LIST_STYLE}">`);
        listType = 'ul';
      }
      out.push(`<li>${renderInline(unordered[1])}</li>`);
      continue;
    }

    const ordered = line.match(/^\d+\.\s+(.*)$/);
    if (ordered) {
      if (listType !== 'ol') {
        closeList();
        out.push(`<ol style="${LIST_STYLE}">`);
        listType = 'ol';
      }
      out.push(`<li>${renderInline(ordered[1])}</li>`);
      continue;
    }

    closeList();
    out.push(`<p style="margin:0 0 16px;">${renderInline(line)}</p>`);
  }

  closeList();
  return out.join('\n');
};

const breadcrumbs = (label, prefix = '') => `<nav aria-label="Breadcrumb" style="${NAV_STYLE}">
  <a href="${prefix}/" style="${LINK_STYLE}">Home</a> <span aria-hidden="true">/</span>
  <a href="${prefix}/resources/" style="${LINK_STYLE}">Health Resources</a>
  ${label ? `<span aria-hidden="true">/</span> <span>${escapeHtml(label)}</span>` : ''}
</nav>`;

const renderHome = ({ articles }) => `<main style="${PAGE_STYLE}">
  <h1 style="${H1_STYLE}">Your Health Hub: Free Health Calculators and Personalized Care Plans</h1>
  <p style="font-size:1.1rem;color:#4A5A55;margin:0 0 16px;">Health Fingerprint helps you understand your body with free, evidence-based calculators, personalized meal plans, and practical nutrition information. Use the tools below to estimate your needs, then explore our health library for guidance you can act on.</p>
  <img src="/images/hero-bowl.webp" alt="A colorful, healthy meal bowl with fresh vegetables" width="672" height="448" loading="eager" fetchpriority="high" decoding="async" style="display:block;width:100%;max-width:680px;height:auto;aspect-ratio:3/2;object-fit:cover;object-position:center;border-radius:16px;margin:20px 0 28px;">

  <h2 style="${H2_STYLE}">Free Health Calculators</h2>
  <ul style="${LIST_STYLE}">
    <li><a href="/bmi" style="${LINK_STYLE}">BMI Calculator</a> — estimate body mass index from your height and weight.</li>
    <li><a href="/bmr" style="${LINK_STYLE}">BMR Calculator</a> — estimate the calories your body uses at rest.</li>
    <li><a href="/calories" style="${LINK_STYLE}">Daily Calorie Calculator</a> — estimate maintenance and weight-loss calories.</li>
    <li><a href="/ideal-weight" style="${LINK_STYLE}">Ideal Weight Calculator</a> — explore a healthy weight range for your height.</li>
    <li><a href="/weight-loss" style="${LINK_STYLE}">Weight Loss Planner</a> — build a personalized meal and activity plan.</li>
    <li><a href="/diabetes" style="${LINK_STYLE}">Diabetes Care</a> — understand blood sugar, HbA1c, and daily habits.</li>
    <li><a href="/fitness" style="${LINK_STYLE}">Fitness &amp; Workout Plans</a> — match activity to your goals and experience.</li>
  </ul>

  <h2 style="${H2_STYLE}">Personalized Meal Plans</h2>
  <p style="margin:0 0 16px;">Generate a weekly meal plan around your calorie target, food preferences, health conditions, and the cuisine you actually enjoy. Plans include portion sizes, macronutrients, and the ability to swap or remove individual dishes without losing the rest of your week.</p>

  <h2 style="${H2_STYLE}">Nutrition &amp; Food Library</h2>
  <p style="margin:0 0 16px;">Browse more than 18,000 dishes with calories, protein, carbohydrates, fat, fiber, sugar, sodium, and practical health notes. Compare foods and find options that fit your plan. <a href="/food-library/" style="${LINK_STYLE}">Open the Food Library</a>.</p>

  <h2 style="${H2_STYLE}">Health Resources, Articles &amp; Recipes</h2>
  <p style="margin:0 0 16px;">Read evidence-based guides on diabetes, heart health, nutrition, sleep, fitness, and sustainable lifestyle change. Every article includes key takeaways, and our recipe and exercise guides give you a clear next step.</p>
  <ul style="${LIST_STYLE}">
    ${articles
      .map(
        (article) =>
          `<li><a href="/resources/article/${article.slug}" style="${LINK_STYLE}">${escapeHtml(article.title.en)}</a> — ${escapeHtml(article.excerpt.en)}</li>`,
      )
      .join('\n    ')}
  </ul>
  <p><a href="/resources" style="${LINK_STYLE}">Browse all health resources, recipes, and exercise guides</a>.</p>

  <h2 style="${H2_STYLE}">Privacy, Terms &amp; Medical Disclaimer</h2>
  <ul style="${LIST_STYLE}">
    <li><a href="/privacy" style="${LINK_STYLE}">Privacy Policy</a> — how we handle information and advertising cookies.</li>
    <li><a href="/terms" style="${LINK_STYLE}">Terms of Service</a> — the rules for using Health Fingerprint.</li>
    <li><a href="/cookies" style="${LINK_STYLE}">Cookie Policy</a> — how cookies and web beacons are used.</li>
    <li><a href="/disclaimer" style="${LINK_STYLE}">Medical Disclaimer</a> — educational information is not a substitute for medical care.</li>
    <li><a href="/contact" style="${LINK_STYLE}">Contact Us</a> — questions, corrections, and feedback.</li>
  </ul>
</main>`;

const SEO_GUIDE_SECTIONS = [
  { id: 'bmi', title: 'bmiTitle', subtitle: 'bmiSubtitle', first: 'bmi1', second: 'bmi2' },
  { id: 'bmr', title: 'bmrTitle', subtitle: 'bmrSubtitle', first: 'bmr1', second: 'bmr2' },
  { id: 'tdee', title: 'tdeeTitle', subtitle: 'tdeeSubtitle', first: 'tdee1', second: 'tdee2' },
  { id: 'body-fat', title: 'bodyFatTitle', subtitle: 'bodyFatSubtitle', first: 'bodyFat1', second: 'bodyFat2' },
  { id: 'ideal-weight', title: 'idealTitle', subtitle: 'idealSubtitle', first: 'ideal1', second: 'ideal2' },
  { id: 'how-to', title: 'howTitle', subtitle: 'howSubtitle', first: 'how1', second: 'how2' },
  { id: 'why-health-fingerprint', title: 'whyTitle', subtitle: 'whySubtitle', first: 'why1', second: 'why2' },
];

const renderSeoGuide = (copy, foods) => {
  const sections = SEO_GUIDE_SECTIONS.map(
    ({ id, title, subtitle, first, second }) => `    <section aria-labelledby="calculator-seo-${id}">
      <h2 id="calculator-seo-${id}" style="${H2_STYLE}">${escapeHtml(copy[`calculator.seoGuide.${title}`])}</h2>
      <h3 style="${H3_STYLE}">${escapeHtml(copy[`calculator.seoGuide.${subtitle}`])}</h3>
      <p style="margin:14px 0 0;">${escapeHtml(copy[`calculator.seoGuide.${first}`])}</p>
      <p style="margin:0 0 16px;">${escapeHtml(copy[`calculator.seoGuide.${second}`])}</p>
    </section>`,
  ).join('\n');

  const foodCards = foods
    .map((food, index) => {
      const alt = copy[`calculator.seoGuide.food.${food.id}.alt`]
        .replaceAll('{calories}', String(food.calories))
        .replaceAll('{protein}', String(food.protein));
      const caption = copy['calculator.seoGuide.food.caption']
        .replaceAll('{calories}', String(food.calories))
        .replaceAll('{protein}', String(food.protein));
      const priority = index === 0 ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"';
      return `      <figure style="margin:0;border:1px solid #E2E8F0;border-radius:16px;background:#F8FAFC;overflow:hidden;">
        <img src="${escapeAttr(food.src)}" alt="${escapeAttr(alt)}" width="400" height="300" decoding="async"${priority} style="${FOOD_IMAGE_STYLE}">
        <figcaption style="padding:14px 16px;">
          <h3 style="font-family:inherit;font-size:1rem;color:#0F172A;margin:0 0 4px;font-weight:800;">${escapeHtml(copy[`calculator.seoGuide.food.${food.id}.title`])}</h3>
          <p style="margin:0;font-size:.9rem;color:#475569;">${escapeHtml(caption)}</p>
        </figcaption>
      </figure>`;
    })
    .join('\n');

  return `  <section class="calculator-seo-guide" aria-labelledby="calculator-seo-guide-heading" style="margin-top:32px;border:1px solid #E2E8F0;border-radius:24px;background:#fff;padding:28px;">
    <h2 id="calculator-seo-guide-heading" style="${H2_STYLE}">${escapeHtml(copy['calculator.seoGuide.title'])}</h2>
    <p style="font-size:1rem;color:#374151;margin:0 0 8px;">${escapeHtml(copy['calculator.seoGuide.intro'])}</p>
${sections}
    <section aria-labelledby="calculator-seo-foods-heading" style="margin-top:24px;">
      <h2 id="calculator-seo-foods-heading" style="${H2_STYLE}">${escapeHtml(copy['calculator.seoGuide.food.title'])}</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:16px;">
${foodCards}
      </div>
    </section>
  </section>`;
};

const renderCalculatorLanding = ({ guide, foods }) => {
  const copy = guide.en;
  return `<header style="background:#fff;border-bottom:1px solid #E4ECE5;">
  <nav aria-label="Primary" style="max-width:1440px;margin:0 auto;padding:14px 24px;display:flex;align-items:center;gap:22px;flex-wrap:wrap;font-size:.9rem;font-weight:700;">
    <a href="/" style="color:#0F4C3A;text-decoration:none;font-size:1.05rem;">🌿 Health Fingerprint</a>
    <a href="/" style="${LINK_STYLE}">Calculators</a>
    <a href="/meal-planner" style="${LINK_STYLE}">Meal Planner</a>
    <a href="/food-library/" style="${LINK_STYLE}">Food Library</a>
    <a href="/resources" style="${LINK_STYLE}">Resources</a>
    <a href="/about" style="${LINK_STYLE}">About</a>
    <a href="/contact" style="${LINK_STYLE}">Contact</a>
  </nav>
</header>
<main class="lcp-calculator-landing" style="${PAGE_STYLE}">
  <p style="margin:0 0 12px;color:#047857;font-size:.75rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;">Evidence-based · WHO · CDC · NIH</p>
  <h1 style="${LANDING_H1_STYLE}">From Guessing to Gourmet in 30 Seconds</h1>
  <p style="font-size:1.1rem;color:#4A5A55;margin:0 0 24px;">Clinical-grade calculators for BMI, BMR, TDEE, body fat, and ideal weight—verified against trusted public-health guidance and turned into meals you want to eat.</p>
  <section style="border:1px solid #E2E8F0;border-radius:24px;background:#fff;padding:28px;margin:24px 0;">
    <h2 style="${H2_STYLE}">Calculate your health and nutrition results</h2>
    <p style="margin:0 0 16px;">Enter your age, gender, height, weight, activity level, and goal to see a live preview and evidence-based estimates.</p>
    <ul style="${LIST_STYLE}">
      <li><a href="/bmi" style="${LINK_STYLE}">BMI calculator</a></li>
      <li><a href="/bmr" style="${LINK_STYLE}">BMR calculator</a></li>
      <li><a href="/calories" style="${LINK_STYLE}">Daily calorie and TDEE calculator</a></li>
      <li><a href="/body-fat" style="${LINK_STYLE}">Body fat calculator</a></li>
      <li><a href="/ideal-weight" style="${LINK_STYLE}">Ideal weight calculator</a></li>
    </ul>
  </section>
  <section style="border-radius:28px;background:#0F172A;padding:28px;color:#fff;">
    <h2 style="color:#fff;font-size:1.5rem;margin:0 0 12px;">Ready to turn your calorie target into real meals?</h2>
    <p style="margin:0 0 18px;color:#CBD5E1;">Explore Egyptian and Eastern European dishes, gluten-free options, and practical meal planning.</p>
    <a href="/meal-plan" style="display:inline-block;border-radius:999px;background:#fff;color:#0F172A;padding:14px 22px;font-weight:800;text-decoration:none;">Continue to your meal plan</a>
  </section>
  <p style="margin-top:24px;"><a href="/meal-planner" style="${LINK_STYLE}">Explore Your Health Hub</a> · <a href="/food-library/" style="${LINK_STYLE}">Browse the food library</a></p>
${renderSeoGuide(copy, foods)}
</main>
<footer style="background:#0F4C3A;color:#fff;border-radius:32px 32px 0 0;padding:40px 24px 24px;font-size:15px;line-height:1.7;">
  <div style="max-width:1120px;margin:0 auto;">
    <a href="/" style="color:#fff;font-size:18px;font-weight:800;text-decoration:none;">🌿 Health Fingerprint</a>
    <p style="color:rgba(255,255,255,.9);margin:10px 0 18px;">Practical, evidence-based calculators, food information, and guides for everyday decisions.</p>
    <nav aria-label="Follow Health Fingerprint" style="display:flex;gap:12px;margin-bottom:24px;">
      <a href="https://www.instagram.com/healthfingerprint/" target="_blank" rel="noopener noreferrer" aria-label="Health Fingerprint on Instagram" style="color:#fff;">Instagram</a>
      <a href="https://www.facebook.com/healthfingerprint" target="_blank" rel="noopener noreferrer" aria-label="Health Fingerprint on Facebook" style="color:#fff;">Facebook</a>
      <a href="https://www.threads.net/@healthfingerprint" target="_blank" rel="noopener noreferrer" aria-label="Health Fingerprint on Threads" style="color:#fff;">Threads</a>
    </nav>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:24px;">
      <div><h2 style="color:#D97706;font-size:12px;text-transform:uppercase;letter-spacing:.12em;margin:0 0 12px;">Platform</h2><a href="/meal-planner" style="${FOOTER_LINK_STYLE}">Meal Planner</a><br><a href="/food-library/" style="${FOOTER_LINK_STYLE}">Food Library</a></div>
      <div><h2 style="color:#D97706;font-size:12px;text-transform:uppercase;letter-spacing:.12em;margin:0 0 12px;">Learn</h2><a href="/about" style="${FOOTER_LINK_STYLE}">About</a><br><a href="/resources" style="${FOOTER_LINK_STYLE}">Resources</a></div>
      <div><h2 style="color:#D97706;font-size:12px;text-transform:uppercase;letter-spacing:.12em;margin:0 0 12px;">Help</h2><a href="/contact" style="${FOOTER_LINK_STYLE}">Contact</a><br><a href="/privacy" style="${FOOTER_LINK_STYLE}">Privacy</a><br><a href="/terms" style="${FOOTER_LINK_STYLE}">Terms</a></div>
    </div>
    <p style="font-size:12px;color:rgba(255,255,255,.9);border-top:1px solid rgba(255,255,255,.16);margin:28px 0 0;padding-top:18px;">Educational information only. Not medical advice, diagnosis, or treatment. Calculator results are estimates; ask a qualified professional about personal health questions.</p>
  </div>
</footer>`;
};

const renderResources = ({ articles, recipes, exerciseGuides }) => `<main style="${PAGE_STYLE}">
  ${breadcrumbs('')}
  <h1 style="${H1_STYLE}">Health Resources: Articles, Recipes &amp; Exercise Guides</h1>
  <p style="font-size:1.1rem;color:#4A5A55;margin:0 0 16px;">Practical, evidence-based health information you can read in minutes and use the same day. Explore nutrition guides, condition-specific articles, healthy recipes, and exercise routines with clear instructions.</p>

  <h2 style="${H2_STYLE}">Health Articles</h2>
  <ul style="${LIST_STYLE}">
    ${articles
      .map(
        (article) =>
          `<li><a href="/resources/article/${article.slug}" style="${LINK_STYLE}">${escapeHtml(article.title.en)}</a> — ${escapeHtml(article.excerpt.en)} <span style="${MUTED_STYLE}">(${article.readTime} min read)</span></li>`,
      )
      .join('\n    ')}
  </ul>

  <h2 style="${H2_STYLE}">Healthy Recipes</h2>
  <ul style="${LIST_STYLE}">
    ${recipes
      .map(
        (recipe) =>
          `<li><a href="/resources/recipe/${recipe.slug}" style="${LINK_STYLE}">${escapeHtml(recipe.title.en)}</a> — ${escapeHtml(recipe.description.en)} <span style="${MUTED_STYLE}">(${escapeHtml(recipe.prepTime.en)})</span></li>`,
      )
      .join('\n    ')}
  </ul>

  <h2 style="${H2_STYLE}">Exercise Guides</h2>
  <ul style="${LIST_STYLE}">
    ${exerciseGuides
      .map(
        (guide) =>
          `<li><a href="/resources/exercise/${guide.slug}" style="${LINK_STYLE}">${escapeHtml(guide.title.en)}</a> — ${escapeHtml(guide.description.en)} <span style="${MUTED_STYLE}">(${guide.duration} min)</span></li>`,
      )
      .join('\n    ')}
  </ul>

  <h2 style="${H2_STYLE}">Keep Exploring</h2>
  <ul style="${LIST_STYLE}">
    <li><a href="/food-library/" style="${LINK_STYLE}">Food Library</a> — nutrition facts for more than 18,000 dishes.</li>
    <li><a href="/weight-loss" style="${LINK_STYLE}">Weight Loss Planner</a> — build a personalized weekly meal plan.</li>
    <li><a href="/diabetes" style="${LINK_STYLE}">Diabetes Care</a> — blood sugar, HbA1c, and daily habits.</li>
    <li><a href="/fitness" style="${LINK_STYLE}">Fitness Tools</a> — calculators and workout planning.</li>
  </ul>
</main>`;

const renderArticle = ({ article, articles, lang = 'en' }) => {
  const related = [
    ...articles.filter((item) => item.category === article.category && item.slug !== article.slug),
    ...articles.filter((item) => item.category !== article.category && item.slug !== article.slug),
  ].slice(0, 3);
  const title = localizedText(article.title, lang);
  const excerpt = localizedText(article.excerpt, lang);
  const content = localizedText(article.content, lang);
  const takeaways = localizedList(article.takeaways, lang);
  const prefix = lang === 'en' ? '' : `/${lang}`;

  return `<main style="${PAGE_STYLE}">
  ${breadcrumbs(title, prefix)}
  <article>
    <p style="${MUTED_STYLE}">${escapeHtml(article.category)} &middot; ${article.readTime} min read &middot; ${escapeHtml(article.publishedAt)}</p>
    <p style="${MUTED_STYLE}">Reviewed by the <a href="${prefix}/about/" style="${LINK_STYLE}">HealthFingerprint Medical Team</a>.</p>
    <h1 style="${H1_STYLE}">${escapeHtml(title)}</h1>
    <p style="font-size:1.1rem;color:#4A5A55;margin:0 0 16px;">${escapeHtml(excerpt)}</p>
    ${markdownToHtml(content)}

    <h2 style="${H2_STYLE}">Key Takeaways</h2>
    <ul style="${LIST_STYLE}">
      ${takeaways.map((point) => `<li>${escapeHtml(point)}</li>`).join('\n      ')}
    </ul>

    <h2 style="${H2_STYLE}">Related Articles</h2>
    <ul style="${LIST_STYLE}">
      ${related
        .map(
          (item) =>
            `<li><a href="${prefix}/resources/article/${item.slug}/" style="${LINK_STYLE}">${escapeHtml(localizedText(item.title, lang))}</a></li>`,
        )
        .join('\n      ')}
    </ul>

    <p style="margin-top:32px;"><a href="${prefix}/resources/" style="${LINK_STYLE}">&larr; Back to all health resources</a></p>
  </article>
</main>`;
};

const renderRecipe = ({ recipe, articles }) => `<main style="${PAGE_STYLE}">
  ${breadcrumbs(recipe.title.en)}
  <article>
    ${recipe.imageUrl ? `<img src="${escapeAttr(recipe.imageUrl)}" alt="${escapeAttr(recipe.title.en)}" width="800" height="800" style="display:block;width:100%;max-width:800px;height:auto;aspect-ratio:1;object-fit:cover;border-radius:24px;margin:0 auto 24px;" />` : ''}
    <p style="${MUTED_STYLE}">${escapeHtml(recipe.cuisine.en)} &middot; ${escapeHtml(recipe.prepTime.en)} &middot; ${recipe.nutrition.calories} kcal</p>
    <h1 style="${H1_STYLE}">${escapeHtml(recipe.title.en)}</h1>
    <p style="font-size:1.1rem;color:#4A5A55;margin:0 0 16px;">${escapeHtml(recipe.description.en)}</p>

    <h2 style="${H2_STYLE}">Ingredients</h2>
    <ul style="${LIST_STYLE}">
      ${recipe.ingredients.en.map((item) => `<li>${escapeHtml(item)}</li>`).join('\n      ')}
    </ul>

    <h2 style="${H2_STYLE}">Instructions</h2>
    <ol style="${LIST_STYLE}">
      ${recipe.instructions.en.map((step) => `<li>${escapeHtml(step)}</li>`).join('\n      ')}
    </ol>

    <h2 style="${H2_STYLE}">Nutrition per Serving</h2>
    <ul style="${LIST_STYLE}">
      <li>Calories: ${recipe.nutrition.calories} kcal</li>
      <li>Protein: ${recipe.nutrition.protein} g</li>
      <li>Carbohydrates: ${recipe.nutrition.carbs} g</li>
      <li>Fat: ${recipe.nutrition.fat} g</li>
    </ul>

    <h2 style="${H2_STYLE}">Plan With This Recipe</h2>
    <ul style="${LIST_STYLE}">
      ${recipe.foodLibraryDishId ? `<li><a href="/food-library/${escapeAttr(recipe.foodLibraryDishId)}/" style="${LINK_STYLE}">See Full Nutrition Facts</a></li>` : ''}
      <li><a href="/fitness" style="${LINK_STYLE}">Calorie and macro calculator</a></li>
    </ul>

    <h2 style="${H2_STYLE}">Read More About Nutrition</h2>
    <ul style="${LIST_STYLE}">
      ${articles
        .slice(0, 3)
        .map(
          (article) =>
            `<li><a href="/resources/article/${article.slug}" style="${LINK_STYLE}">${escapeHtml(article.title.en)}</a></li>`,
        )
        .join('\n      ')}
    </ul>

    <p style="margin-top:32px;"><a href="/resources" style="${LINK_STYLE}">&larr; Back to all health resources</a></p>
  </article>
</main>`;

const renderExercise = ({ guide, exerciseGuides }) => {
  const related = [
    ...exerciseGuides.filter((item) => item.category === guide.category && item.slug !== guide.slug),
    ...exerciseGuides.filter((item) => item.category !== guide.category && item.slug !== guide.slug),
  ].slice(0, 3);

  return `<main style="${PAGE_STYLE}">
  ${breadcrumbs(guide.title.en)}
  <article>
    <p style="${MUTED_STYLE}">${escapeHtml(guide.category)} &middot; ${guide.duration} min &middot; ${guide.caloriesBurned} kcal &middot; ${escapeHtml(guide.difficulty)}</p>
    <h1 style="${H1_STYLE}">${escapeHtml(guide.title.en)}</h1>
    <p style="font-size:1.1rem;color:#4A5A55;margin:0 0 16px;">${escapeHtml(guide.description.en)}</p>

    <h2 style="${H2_STYLE}">Benefits</h2>
    <ul style="${LIST_STYLE}">
      ${guide.benefits.en.map((item) => `<li>${escapeHtml(item)}</li>`).join('\n      ')}
    </ul>

    <h2 style="${H2_STYLE}">How to Do It</h2>
    <ol style="${LIST_STYLE}">
      ${guide.instructions.en.map((step) => `<li>${escapeHtml(step)}</li>`).join('\n      ')}
    </ol>

    <h2 style="${H2_STYLE}">Tips</h2>
    <ul style="${LIST_STYLE}">
      ${guide.tips.en.map((tip) => `<li>${escapeHtml(tip)}</li>`).join('\n      ')}
    </ul>

    <h2 style="${H2_STYLE}">Related Exercise Guides</h2>
    <ul style="${LIST_STYLE}">
      ${related
        .map(
          (item) =>
            `<li><a href="/resources/exercise/${item.slug}" style="${LINK_STYLE}">${escapeHtml(item.title.en)}</a></li>`,
        )
        .join('\n      ')}
    </ul>

    <p style="margin-top:32px;"><a href="/resources" style="${LINK_STYLE}">&larr; Back to all health resources</a></p>
  </article>
</main>`;
};

const articleJsonLd = (article) => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: article.title.en,
  description: article.excerpt.en,
  datePublished: article.publishedAt,
  author: {
    '@type': 'Person',
    name: 'HealthFingerprint Medical Team',
    url: `${SITE_BASE}/about`,
  },
  publisher: { '@type': 'Organization', name: 'Health Fingerprint', url: `${SITE_BASE}/` },
  mainEntityOfPage: canonicalUrl(`/resources/article/${article.slug}`),
});

const recipeJsonLd = (recipe) => ({
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: recipe.title.en,
  description: recipe.description.en,
  image: recipe.imageUrl ? [`${SITE_BASE}${recipe.imageUrl}`] : undefined,
  recipeCategory: recipe.cuisine.en,
  prepTime: `PT${recipe.prepTime.en.replace(/\D/g, '')}M`,
  recipeIngredient: recipe.ingredients.en,
  recipeInstructions: recipe.instructions.en.map((step, index) => ({
    '@type': 'HowToStep',
    position: index + 1,
    text: step,
  })),
  nutrition: {
    '@type': 'NutritionInformation',
    calories: `${recipe.nutrition.calories} calories`,
    proteinContent: `${recipe.nutrition.protein} g`,
    carbohydrateContent: `${recipe.nutrition.carbs} g`,
    fatContent: `${recipe.nutrition.fat} g`,
  },
});

const exerciseJsonLd = (guide) => ({
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  name: guide.title.en,
  description: guide.description.en,
  totalTime: `PT${guide.duration}M`,
  step: guide.instructions.en.map((text, index) => ({
    '@type': 'HowToStep',
    position: index + 1,
    text,
  })),
});

const TRANSLATION_KEY_PATTERN = /^[a-z][\w-]*(?:\.[\w-]+)+$/i;

/**
 * Fails the build if a route's metadata still contains a raw translation key
 * (for example `seo.home.title`) or an empty value. This keeps unresolved
 * i18n keys out of prerendered titles and descriptions.
 */
const assertResolvedMeta = (meta) => {
  for (const field of ['title', 'description']) {
    const raw = meta[field];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value || TRANSLATION_KEY_PATTERN.test(value)) {
      throw new Error(
        `Refusing to prerender ${meta.route ?? 'unknown route'}: unresolved ${field} (${JSON.stringify(raw)}).`,
      );
    }
  }
};

const applyHead = (html, meta) => {
  assertResolvedMeta(meta);
  if (!String(meta.canonical || '').endsWith('/')) {
    throw new Error(`Refusing to prerender ${meta.route ?? 'unknown route'}: canonical must be slash-terminated.`);
  }
  const rootRoutePreload = html.match(/<link\b[^>]*data-root-route-preload[^>]*>/i)?.[0];
  // Emit an explicit directive in raw HTML: localized routes stay
  // noindex,follow while every indexable route is explicitly index,follow.
  const robotsContent =
    meta.robots ?? (LOCALIZED_ROUTE.test(meta.route ?? '') ? 'noindex, follow' : 'index, follow');
  const tags = [
    `<meta name="description" content="${escapeAttr(meta.description)}" data-prerender="true" data-rh="true">`,
    `<meta name="robots" content="${escapeAttr(robotsContent)}" data-prerender="true">`,
    `<link rel="canonical" href="${escapeAttr(meta.canonical)}" data-prerender="true">`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" data-prerender="true">`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" data-prerender="true">`,
    `<meta property="og:type" content="${meta.type}" data-prerender="true">`,
    `<meta property="og:url" content="${escapeAttr(meta.canonical)}" data-prerender="true">`,
    `<meta property="og:site_name" content="Health Fingerprint" data-prerender="true">`,
    `<meta name="twitter:card" content="summary_large_image" data-prerender="true">`,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" data-prerender="true">`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" data-prerender="true">`,
  ];

  if (meta.preloadImage) {
    tags.push(
      `<link rel="preload" as="image" href="${escapeAttr(meta.preloadImage)}" fetchpriority="high" data-prerender="true">`,
    );
  }

  if (meta.route === '/' && rootRoutePreload) {
    tags.push(rootRoutePreload.replace(/\sdata-root-route-preload\b/i, ' data-prerender="true"'));
  }

  if (meta.jsonLd) {
    const json = JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c');
    tags.push(`<script type="application/ld+json" data-prerender="true">${json}</script>`);
  }

  return html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<meta[^>]*data-prerender="true"[^>]*>\s*/gi, '')
    .replace(/<meta\b(?=[^>]*\bname=["']description["'])[^>]*>\s*/gi, '')
    .replace(/<link[^>]*data-prerender="true"[^>]*>\s*/gi, '')
    .replace(/<link\b[^>]*data-root-route-preload[^>]*>\s*/gi, '')
    .replace(/<script[^>]*data-prerender="true"[^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace('</head>', `    ${tags.join('\n    ')}\n  </head>`);
};

const applyBody = (html, bodyHtml, noscript) => {
  const rootPattern = /<div id="root">[\s\S]*<\/div>\s*<\/body>/i;
  if (!rootPattern.test(html)) {
    throw new Error('Could not find the #root container in dist/index.html.');
  }
  // The prerendered copy is always English. Pin it to LTR: /style.css applies
  // `html:not([dir]){direction:rtl}`, and without this the prerendered body
  // mirrors horizontally when that stylesheet lands after first paint (CLS).
  const ltrBody = bodyHtml.replace(/<main\b/, '<main dir="ltr"');
  return html.replace(rootPattern, `<div id="root">${ltrBody}${noscript}</div>\n  </body>`);
};

const readDishIdsFromSitemap = async () => {
  const sitemap = await readFile(SITEMAP_PATH, 'utf8');
  const ids = new Set();
  for (const [, rawLoc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const loc = rawLoc.replaceAll('&amp;', '&');
    const url = new URL(loc, `${SITE_BASE}/`);
    if (url.origin !== new URL(SITE_BASE).origin) continue;
    const match = url.pathname.match(/^\/food-library\/([^/]+)\/?$/);
    if (match) ids.add(match[1]);
  }
  return [...ids];
};

const readDishSeoData = async () => {
  try {
    return JSON.parse(await readFile(DISH_DATA_PATH, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    return (await readDishIdsFromSitemap()).map((id) => ({ id, name_en: `Dish ${id}` }));
  }
};

const dishJsonLd = (dish) => ({
  '@context': 'https://schema.org',
  // Informational food page, not an e-commerce product. Product markup would
  // require offers/review/aggregateRating and trigger rich-result errors.
  '@type': 'WebPage',
  name: dish.name_en || `Dish ${dish.id}`,
  description: `Nutrition information per 100 g for ${dish.name_en || `dish ${dish.id}`}.`,
  image: dish.image_url ? [`${SITE_BASE}${dish.image_url}`] : undefined,
  url: canonicalUrl(`/food-library/${dish.id}`),
  additionalProperty: [
    ['Calories', dish.cal_100, 'kcal per 100 g'],
    ['Protein', dish.protein, 'g per 100 g'],
    ['Carbohydrates', dish.carbs, 'g per 100 g'],
    ['Fat', dish.fat, 'g per 100 g'],
  ]
    .filter(([, value]) => value != null)
    .map(([name, value, unitText]) => ({ '@type': 'PropertyValue', name, value, unitText })),
});

const buildPrerenderedPages = async () => {
  const { articles, recipes, exerciseGuides } = await loadContentData();
  // The homepage guide reuses the same i18n catalog that the React t() calls
  // read, so the prerendered English copy never drifts from the app strings.
  const seoGuide = JSON.parse(await readFile(SEO_GUIDE_PATH, 'utf8'));
  const seoFoods = JSON.parse(await readFile(SEO_FOODS_PATH, 'utf8'));
  // Prerendered routes get a real visible <h1> from the static body, so remove
  // the old sr-only fallback heading to avoid duplicate H1s on those pages.
  const shell = (await readFile(SHELL_PATH, 'utf8')).replace(/<h1 class="sr-only"[\s\S]*?<\/h1>\s*/i, '');
  // Only the body <noscript> is the app's no-JS content fallback. The <head>
  // also has a <noscript> font-stylesheet fallback, so scope the lookup to the
  // body to avoid injecting the font link into #root.
  const bodyMarkup = shell.slice(shell.search(/<body[\s>]/i));
  const noscript = bodyMarkup.match(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/i)?.[0] ?? '';

  const pages = [
    {
      route: '/',
      body: renderCalculatorLanding({ guide: seoGuide, foods: seoFoods }),
      meta: {
        route: '/',
        title: 'From Guessing to Gourmet in 30 Seconds | Health Fingerprint',
        description:
          'Calculate BMI, BMR, TDEE, body fat, ideal weight, and macros with evidence-based formulas, then turn your results into real meals.',
        canonical: canonicalUrl('/'),
        type: 'website',
        preloadImage: seoFoods[0]?.src,
      },
    },
    {
      route: '/meal-planner',
      body: renderHome({ articles }),
      meta: {
        title: 'Your Health Hub | Health Fingerprint',
        description: 'Explore health tools, global dishes, personalized guidance, and practical health resources.',
        canonical: canonicalUrl('/meal-planner'),
        type: 'website',
        preloadImage: '/images/hero-bowl.webp',
      },
    },
    {
      route: '/resources',
      body: renderResources({ articles, recipes, exerciseGuides }),
      meta: {
        title: 'Health Resources: Articles, Recipes & Exercise Guides | Health Fingerprint',
        description:
          'Evidence-based health articles, healthy recipes, and exercise guides covering diabetes, cholesterol, nutrition, sleep, fitness, and sustainable lifestyle habits.',
        canonical: canonicalUrl('/resources'),
        type: 'website',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Health Resources: Articles, Recipes & Exercise Guides',
          description:
            'Evidence-based health articles, healthy recipes, and exercise guides from Health Fingerprint.',
          url: canonicalUrl('/resources'),
          isPartOf: { '@type': 'WebSite', name: 'Health Fingerprint', url: canonicalUrl('/') },
        },
      },
    },
    ...articles.map((article) => ({
      route: `/resources/article/${article.slug}`,
      body: renderArticle({ article, articles }),
      meta: {
        title: `${article.title.en} | Health Fingerprint`,
        description: article.excerpt.en,
        canonical: canonicalUrl(`/resources/article/${article.slug}`),
        type: 'article',
        jsonLd: articleJsonLd(article),
      },
    })),
    // Localized articles stay available through translated internal links but
    // are intentionally noindex,follow, so they are omitted from the sitemap.
    ...LOCALIZED_LANGUAGES.flatMap((lang) =>
      articles
        .filter((article) => hasTranslation(article.title, lang) && hasTranslation(article.content, lang))
        .map((article) => {
          const route = `/${lang}/resources/article/${article.slug}`;
          const title = localizedText(article.title, lang);
          const description = localizedText(article.excerpt, lang);
          return {
            route,
            body: renderArticle({ article, articles, lang }),
            meta: {
              route,
              title: `${title} | Health Fingerprint`,
              description,
              canonical: canonicalUrl(route),
              type: 'article',
              jsonLd: {
                ...articleJsonLd(article),
                headline: title,
                description,
                mainEntityOfPage: canonicalUrl(route),
              },
            },
          };
        }),
    ),
    ...recipes.map((recipe) => ({
      route: `/resources/recipe/${recipe.slug}`,
      body: renderRecipe({ recipe, articles }),
      meta: {
        title: `${recipe.title.en} | Health Fingerprint`,
        description: recipe.description.en,
        canonical: canonicalUrl(`/resources/recipe/${recipe.slug}`),
        type: 'article',
        jsonLd: recipeJsonLd(recipe),
      },
    })),
    ...exerciseGuides.map((guide) => ({
      route: `/resources/exercise/${guide.slug}`,
      body: renderExercise({ guide, exerciseGuides }),
      meta: {
        title: `${guide.title.en} | Health Fingerprint`,
        description: guide.description.en,
        canonical: canonicalUrl(`/resources/exercise/${guide.slug}`),
        type: 'article',
        jsonLd: exerciseJsonLd(guide),
      },
    })),
  ];

  // These React routes also need route-specific metadata in the raw HTML,
  // before the client bundle runs and Helmet takes over.
  const metadataOnlyPages = [
    {
      route: '/food-library',
      title: 'Food Library | Browse 18,000+ Dishes | Health Fingerprint',
      description:
        'Explore detailed nutrition data, macros, and calories for over 18,980 local and international dishes. Search and filter our comprehensive food database.',
    },
    {
      route: '/fitness',
      title: 'Fitness & Health Calculator | Health Fingerprint',
      description: 'Calculate your BMI, BMR, TDEE, and VO2 Max instantly with evidence-based formulas.',
    },
    {
      route: '/bmi',
      title: 'BMI Calculator | Health Fingerprint',
      description: 'Calculate body mass index with the metric or imperial formula and explore a healthy BMI range.',
    },
    {
      route: '/bmr',
      title: 'BMR Calculator | Health Fingerprint',
      description: 'Compare Mifflin–St Jeor, Harris–Benedict, and Katch–McArdle basal metabolic rate estimates.',
    },
    {
      route: '/calories',
      title: 'Daily Calories and TDEE Calculator | Health Fingerprint',
      description: 'Estimate maintenance calories and daily targets using your activity level and goal.',
    },
    {
      route: '/body-fat',
      title: 'Body Fat Calculator | Health Fingerprint',
      description: 'Estimate body fat with body measurements and learn about body-composition formulas.',
    },
    {
      route: '/ideal-weight',
      title: 'Ideal Weight Calculator | Health Fingerprint',
      description: 'Compare ideal-weight formulas and a healthy BMI-based weight range.',
    },
    {
      route: '/meal-plan',
      title: 'Personalized Meal Plan | Health Fingerprint',
      description: 'Continue from your calculator results to build a personalized meal plan.',
    },
    {
      route: '/weight-loss',
      title: 'Weight & Fitness Plan Builder | Health Fingerprint',
      description: 'Build a personalized weight loss and fitness plan tailored to your goals, activity, and favorite cuisines.',
    },
    {
      route: '/diabetes',
      title: 'Diabetes Management | Health Fingerprint',
      description: 'Review diabetes-related lab results and build practical meal and workout plans to support your health.',
    },
    {
      route: '/workout-plan',
      title: 'Workout Plan Builder | Health Fingerprint',
      description: 'Create a personalized weekly workout plan based on your goals, experience, available equipment, and schedule.',
    },
    {
      route: '/smartwatch-sync',
      title: 'Smartwatch Health Sync | Health Fingerprint',
      description: 'Connect health data from a compatible smartwatch to review activity, hydration, and wellness trends.',
    },
    {
      route: '/about',
      title: 'About Us | Health Fingerprint',
      description: "Learn about Health Fingerprint's mission to make evidence-based health guidance accessible to everyone.",
    },
    {
      route: '/login',
      title: 'Login | Health Fingerprint',
      description: 'Sign in to access your personalized health plan.',
    },
    {
      route: '/register',
      title: 'Sign Up | Health Fingerprint',
      description: 'Create a free account to start your health journey.',
    },
    {
      route: '/contact',
      title: 'Contact Us | Health Fingerprint',
      description: 'Get in touch with the Health Fingerprint team.',
    },
    {
      route: '/privacy',
      title: 'Privacy Policy | Health Fingerprint',
      description: 'Learn how Health Fingerprint protects your personal and health data.',
    },
    {
      route: '/terms',
      title: 'Terms of Service | Health Fingerprint',
      description: 'Review the terms and conditions for using Health Fingerprint.',
    },
    {
      route: '/cookies',
      title: 'Cookie Policy | Health Fingerprint',
      description: 'Learn how Health Fingerprint uses cookies and how you can manage them.',
    },
    {
      route: '/disclaimer',
      title: 'Medical Disclaimer | Health Fingerprint',
      description: 'Important information about the educational nature of Health Fingerprint content.',
    },
    ...(await readDishSeoData()).map((dish) => ({
      route: `/food-library/${dish.id}`,
      title: `${dish.name_en || `Dish ${dish.id}`} Nutrition Facts & Calories | Health Fingerprint`,
      description: `Nutrition facts per 100 g for ${dish.name_en || `dish ${dish.id}`}: ${dish.cal_100 ?? 'N/A'} kcal, ${dish.protein ?? 'N/A'} g protein, ${dish.carbs ?? 'N/A'} g carbohydrates, and ${dish.fat ?? 'N/A'} g fat.`,
      jsonLd: dishJsonLd(dish),
    })),
  ].map(({ route, title, description, jsonLd, canonical }) => ({
    route,
    body: '',
    meta: {
      route,
      title,
      description,
      canonical: canonical ?? canonicalUrl(route),
      type: 'website',
      jsonLd,
    },
  }));

  pages.push(...metadataOnlyPages);

  for (const page of pages) {
    const html = applyHead(applyBody(shell, page.body, noscript), page.meta);
    const outputPath =
      page.route === '/'
        ? SHELL_PATH
        : path.join(DIST_DIR, page.route.replace(/^\/+/, ''), 'index.html');

    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, html, 'utf8');
  }

  const redirectRules = [
    '/food-library/*  /food-library/index.html  200',
    '/resources/article/*  /resources/article/index.html  200',
    '/resources/recipe/*  /resources/recipe/index.html  200',
    '/resources/exercise/*  /resources/exercise/index.html  200',
    '/landing/*  /landing/index.html  200',
    '/en/landing/*  /en/landing/index.html  200',
    '/fr/landing/*  /fr/landing/index.html  200',
    '/es/landing/*  /es/landing/index.html  200',
    '/ar/landing/*  /ar/landing/index.html  200',
    '/hi/landing/*  /hi/landing/index.html  200',
    '/de/landing/*  /de/landing/index.html  200',
    '/*  /index.html  200',
  ].join('\n') + '\n';
  await writeFile(path.join(DIST_DIR, '_redirects'), redirectRules, 'utf8');

  console.log(
    `SUCCESS: Prerendered ${pages.length} static pages ` +
      `(${1 + articles.length + recipes.length + exerciseGuides.length} resource routes, ` +
      `${metadataOnlyPages.length} metadata routes) in dist/.`,
  );
};

buildPrerenderedPages().catch((err) => {
  console.error('Failed to prerender static pages:', err);
  process.exit(1);
});
