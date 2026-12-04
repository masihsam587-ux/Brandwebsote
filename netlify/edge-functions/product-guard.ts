export interface EdgeContextLike {
  next(): Promise<Response>;
  rewrite?(path: string): Promise<Response>;
}

export interface EdgeSupabaseProductRow {
  id: string;
  title: string;
  description?: string | null;
  price?: number | string | null;
  cover_image?: string | null;
  categories?: { name?: string | null } | null;
}

const SAFE_SLUG_CHARS_RE = /^[a-z0-9-]+$/;
const SUPABASE_TIMEOUT_MS = 4000;

function isSafeSlug(slug: string): boolean {
  return (
    slug.length > 0 &&
    slug.length <= 140 &&
    SAFE_SLUG_CHARS_RE.test(slug) &&
    !slug.startsWith('-') &&
    !slug.endsWith('-') &&
    !slug.includes('--')
  );
}

function getEdgeEnv(key: string): string {
  const g = globalThis as unknown as {
    Netlify?: { env?: { get(k: string): string | undefined } };
    Deno?: { env?: { get(k: string): string | undefined } };
  };
  const netlifyVal = g.Netlify?.env?.get(key);
  if (typeof netlifyVal === 'string' && netlifyVal.trim()) return netlifyVal.trim();
  const denoVal = g.Deno?.env?.get(key);
  if (typeof denoVal === 'string' && denoVal.trim()) return denoVal.trim();
  if (typeof process !== 'undefined' && process.env?.[key]) {
    return String(process.env[key]).trim();
  }
  return '';
}

export function slugifyEdge(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function buildProductSlugEdge(title: string, id: string): string {
  const base = slugifyEdge(title || 'piece') || 'piece';
  const idSuffix = slugifyEdge(id).slice(0, 8) || 'item';
  const combined = `${base.slice(0, 100)}-${idSuffix}`
    .replace(/-+/g, '-')
    .replace(/(^-|-$)/g, '');
  return combined || 'piece';
}

export function parseProductPath(
  pathname: string
): { locale: 'en' | 'ur'; slug: string } | null {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  let locale: 'en' | 'ur';
  let remainder: string;

  if (clean.startsWith('/ur/product/')) {
    locale = 'ur';
    remainder = clean.slice('/ur/product/'.length);
  } else if (clean.startsWith('/product/')) {
    locale = 'en';
    remainder = clean.slice('/product/'.length);
  } else {
    return null;
  }

  if (!remainder || remainder.includes('/')) {
    return null;
  }

  const normalizedSlug = remainder.toLowerCase();
  if (!isSafeSlug(normalizedSlug)) {
    return null;
  }

  return { locale, slug: normalizedSlug };
}

export function findMatchingActiveProduct(
  rows: EdgeSupabaseProductRow[],
  requestedSlug: string
): EdgeSupabaseProductRow | null {
  const target = requestedSlug.toLowerCase();
  for (const row of rows) {
    if (!row || !row.id) continue;
    const computedSlug = buildProductSlugEdge(String(row.title || ''), String(row.id));
    if (computedSlug === target || String(row.id).toLowerCase() === target) {
      return row;
    }
  }
  return null;
}

function escapeHtmlAttr(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeImageUrl(raw: string | null | undefined, origin: string): string {
  const candidate = String(raw || '').trim();
  if (candidate.startsWith('https://')) return candidate;
  if (candidate.startsWith('/')) return `${origin}${candidate}`;
  return `${origin}/og-default.jpg`;
}

export function buildProductHeadHtml(
  product: EdgeSupabaseProductRow,
  slug: string,
  origin: string,
  locale: 'en' | 'ur'
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const titleText = `${String(product.title || 'Atelier Piece').trim().slice(0, 48)} — CA`;
  const rawDesc = String(product.description || '').replace(/\s+/g, ' ').trim();
  const description = (
    rawDesc ||
    `Shop ${product.title || 'this piece'} from Cinematic Arts in Peshawar, Pakistan. Order in PKR with Cash on Delivery or monthly installments.`
  ).slice(0, 155);
  const canonicalPath = locale === 'ur' ? `/ur/product/${slug}` : `/product/${slug}`;
  const canonicalUrl = `${cleanOrigin}${canonicalPath}`;
  const imageUrl = safeImageUrl(product.cover_image, cleanOrigin);
  const priceNum = Number(product.price || 0);
  const categoryName = String(product.categories?.name || '').trim();

  const lines = [
    `<title>${escapeHtmlText(titleText)}</title>`,
    '<meta name="robots" content="index,follow" />',
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    '<meta property="og:site_name" content="Cinematic Arts" />',
    `<meta property="og:locale" content="${locale === 'ur' ? 'ur_PK' : 'en_PK'}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(titleText)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    '<meta property="og:type" content="product" />',
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(String(product.title || 'Cinematic Arts'))}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtmlAttr(titleText)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(String(product.title || 'Cinematic Arts'))}" />`,
  ];

  if (Number.isFinite(priceNum) && priceNum > 0) {
    lines.push(
      `<meta property="product:price:amount" content="${escapeHtmlAttr(String(Math.round(priceNum)))}" />`,
      '<meta property="product:price:currency" content="PKR" />'
    );
  }
  if (categoryName) {
    lines.push(`<meta property="product:category" content="${escapeHtmlAttr(categoryName)}" />`);
  }

  return lines.join('\n    ');
}

export function injectHeadIntoTemplate(
  templateHtml: string,
  headTagsHtml: string,
  locale: 'en' | 'ur'
): string {
  const dir = locale === 'ur' ? 'rtl' : 'ltr';
  let out = templateHtml.replace(
    /<html\b[^>]*>/i,
    `<html lang="${locale}" dir="${dir}">`
  );
  if (/<!--app-head-start-->[\s\S]*?<!--app-head-end-->/.test(out)) {
    out = out.replace(
      /<!--app-head-start-->[\s\S]*?<!--app-head-end-->/,
      headTagsHtml
    );
  } else {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, headTagsHtml);
  }
  return out;
}

async function render404Response(
  origin: string,
  context: EdgeContextLike
): Promise<Response> {
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  });

  try {
    const res404 = context.rewrite
      ? await context.rewrite('/404.html')
      : await fetch(`${origin}/404.html`);
    const body = await res404.text();
    return new Response(body, { status: 404, headers });
  } catch {
    return new Response('<!doctype html><html><head><title>404 Not Found</title><meta name="robots" content="noindex,nofollow" /></head><body><h1>404 Page Not Found</h1></body></html>', {
      status: 404,
      headers,
    });
  }
}

async function fetchActiveProducts(
  supabaseUrl: string,
  supabaseAnonKey: string
): Promise<EdgeSupabaseProductRow[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
  try {
    const endpoint =
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/products` +
      '?select=id,title,description,price,cover_image,categories(name)&is_active=eq.true&limit=500';
    const res = await fetch(endpoint, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? (data as EdgeSupabaseProductRow[]) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRedirectTarget(
  supabaseUrl: string,
  supabaseAnonKey: string,
  oldSlug: string
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const endpoint =
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/product_slug_redirects` +
      `?select=new_slug&old_slug=eq.${encodeURIComponent(oldSlug)}&limit=1`;
    const res = await fetch(endpoint, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ new_slug?: string }>;
    const candidate = String(rows?.[0]?.new_slug || '').trim().toLowerCase();
    return isSafeSlug(candidate) && candidate !== oldSlug ? candidate : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function productGuard(
  request: Request,
  context: EdgeContextLike
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return context.next();
  }

  const url = new URL(request.url);
  const parsed = parseProductPath(url.pathname);
  if (!parsed) {
    return render404Response(url.origin, context);
  }

  const supabaseUrl = getEdgeEnv('VITE_SUPABASE_URL') || getEdgeEnv('SUPABASE_URL');
  const supabaseAnonKey =
    getEdgeEnv('VITE_SUPABASE_ANON_KEY') || getEdgeEnv('SUPABASE_ANON_KEY');

  // If Supabase credentials are unavailable at edge runtime, fall back to static pre-rendered route
  if (!supabaseUrl || !supabaseAnonKey) {
    const nextRes = await context.next();
    if (nextRes.status === 404) {
      return render404Response(url.origin, context);
    }
    return nextRes;
  }

  const activeRows = await fetchActiveProducts(supabaseUrl, supabaseAnonKey);
  if (activeRows === null) {
    // Transient Supabase failure: preserve pre-rendered static product pages if present
    const nextRes = await context.next();
    if (nextRes.status === 404) {
      return render404Response(url.origin, context);
    }
    return nextRes;
  }

  const matchedProduct = findMatchingActiveProduct(activeRows, parsed.slug);
  if (!matchedProduct) {
    const redirectedSlug = await fetchRedirectTarget(
      supabaseUrl,
      supabaseAnonKey,
      parsed.slug
    );
    if (redirectedSlug) {
      const targetPath =
        parsed.locale === 'ur'
          ? `/ur/product/${redirectedSlug}`
          : `/product/${redirectedSlug}`;
      return Response.redirect(`${url.origin}${targetPath}`, 301);
    }
    return render404Response(url.origin, context);
  }

  const nextRes = await context.next();
  if (nextRes.status !== 404) {
    return nextRes;
  }

  // Newly added active product not yet pre-rendered at build time: serve SPA shell with dynamic OG tags
  try {
    const templateRes = context.rewrite
      ? await context.rewrite('/_template.html')
      : await fetch(`${url.origin}/_template.html`);
    if (templateRes.ok) {
      const rawHtml = await templateRes.text();
      const headTagsHtml = buildProductHeadHtml(
        matchedProduct,
        parsed.slug,
        url.origin,
        parsed.locale
      );
      const html = injectHeadIntoTemplate(rawHtml, headTagsHtml, parsed.locale);
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=60, must-revalidate',
        },
      });
    }
  } catch {
    // Fall back below
  }

  return context.rewrite ? context.rewrite('/index.html') : nextRes;
}
