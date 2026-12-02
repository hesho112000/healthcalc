import { Helmet } from 'react-helmet-async';
import { useLanguage } from '../../context/LanguageContext';

interface SEOProps {
  title: string;
  description: string;
  keywords?: string;
  image?: string;
  url?: string;
  type?: 'website' | 'article';
  locale?: string;
  noindex?: boolean;
}

const BASE_URL = (import.meta.env.VITE_SITE_URL || 'https://healthfingerprint.com').replace(/\/+$/, '');
const DEFAULT_IMAGE = `${BASE_URL}/assets/og-image.png`;
const SITE_NAME = 'Health Fingerprint';
const DEFAULT_TITLE = 'Free Health Calculators & Personalized Care Plans';
const FALLBACK_DESCRIPTION = 'Free health calculators, personalized meal plans, nutrition facts for 18,000+ dishes, and evidence-based health guides.';
// Matches raw translation keys such as `seo.home.title`.
const TRANSLATION_KEY_PATTERN = /^[a-z][\w-]*(?:\.[\w-]+)+$/i;

/**
 * Guards metadata against untranslated dictionary keys and blank values.
 * A raw key must never reach <title>, og:title, twitter:title, or the meta
 * description, so an unresolved value falls back to readable English copy.
 */
const resolveSeoText = (value: string | undefined, fallback: string): string => {
  const text = value?.trim() ?? '';
  if (!text || TRANSLATION_KEY_PATTERN.test(text)) {
    if (import.meta.env.DEV) {
      console.warn(`[seo] Replaced unresolved metadata value "${text || '(empty)'}" with a fallback.`);
    }
    return fallback;
  }
  return text;
};

const LANGUAGES: Array<{ lang: string; label: string }> = [
  { lang: 'en', label: 'English' },
  { lang: 'ar', label: 'العربية' },
  { lang: 'es', label: 'Español' },
  { lang: 'fr', label: 'Français' },
  { lang: 'hi', label: 'हिन्दी' },
  { lang: 'de', label: 'Deutsch' },
];

const LANGUAGE_CODES = new Set(LANGUAGES.map(({ lang }) => lang));

/** Remove an existing `/<lang>` prefix so it is never duplicated. */
const stripLanguagePrefix = (pathname: string): string => {
  const [first, ...rest] = pathname.split('/').filter(Boolean);
  if (first && LANGUAGE_CODES.has(first)) {
    return `/${rest.join('/')}`;
  }
  return pathname;
};

const withTrailingSlash = (pathname: string): string =>
  pathname.endsWith('/') ? pathname : `${pathname}/`;

const SEO: React.FC<SEOProps> = ({
  title,
  description,
  keywords,
  image = DEFAULT_IMAGE,
  url,
  type = 'website',
  locale,
  noindex = false,
}) => {
  const { language } = useLanguage();
  const resolvedTitle = resolveSeoText(title, DEFAULT_TITLE);
  const fullTitle = resolvedTitle.endsWith(`| ${SITE_NAME}`) ? resolvedTitle : `${resolvedTitle} | ${SITE_NAME}`;
  const browserPath =
    typeof window === 'undefined' ? '/' : window.location.pathname;
  const pageUrl = new URL(url ?? browserPath, BASE_URL);
  const currentLocale = locale || language || 'en';
  const [firstPathSegment] = browserPath.split('/').filter(Boolean);
  // Localized routes are deliberately excluded from indexing, but their links
  // should still be followed. Explicit noindex pages behave the same way.
  const isNoindexRoute = noindex || LANGUAGE_CODES.has(firstPathSegment ?? '');
  // Every locale gets its own path-based URL: /<lang>/<path>. Canonical and
  // hreflang must agree on that localized URL to avoid duplicate-content signals.
  const localizedUrl = (lang: string) => {
    const localized = new URL(pageUrl);
    const cleanPath = stripLanguagePrefix(localized.pathname)
      .replace(/^\/+/, '')
      .replace(/\/+$/, '');
    const basePath = cleanPath ? `/${cleanPath}` : '/';
    // English canonicals stay unprefixed; translated routes own `/<lang>/` URLs.
    localized.pathname =
      lang === 'en'
        ? withTrailingSlash(basePath)
        : withTrailingSlash(`/${lang}${basePath === '/' ? '' : basePath}`);
    localized.searchParams.delete('lang');
    localized.hash = '';
    return localized.toString();
  };
  const canonicalUrl = new URL(localizedUrl(currentLocale));
  const metaDescription = resolveSeoText(description, FALLBACK_DESCRIPTION);

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={metaDescription} />
      {keywords && <meta name="keywords" content={keywords} />}
      <meta name="robots" content={isNoindexRoute ? 'noindex, follow' : 'index, follow'} />
      <link rel="canonical" href={canonicalUrl.toString()} />

      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={metaDescription} />
      <meta property="og:image" content={image} />
      <meta property="og:url" content={canonicalUrl.toString()} />
      <meta property="og:site_name" content="Health Fingerprint" />
      <meta property="og:locale" content={currentLocale} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={metaDescription} />
      <meta name="twitter:image" content={image} />

      {LANGUAGES.map(({ lang, label }) => (
        <link key={lang} rel="alternate" hrefLang={lang} href={localizedUrl(lang)} title={label} />
      ))}
      <link rel="alternate" hrefLang="x-default" href={localizedUrl('en')} />
    </Helmet>
  );
};

export default SEO;
