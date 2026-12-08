import test from 'node:test';
import assert from 'node:assert/strict';
import productGuard, {
  buildProductHeadHtml,
  buildProductSlugEdge,
  findMatchingActiveProduct,
  injectHeadIntoTemplate,
  parseProductPath,
} from '../../netlify/edge-functions/product-guard';

test('parseProductPath validates EN and UR product slugs and rejects invalid paths', () => {
  assert.deepEqual(parseProductPath('/product/khaddar-suit-d8da682d'), {
    locale: 'en',
    slug: 'khaddar-suit-d8da682d',
  });
  assert.deepEqual(parseProductPath('/ur/product/khaddar-suit-d8da682d/'), {
    locale: 'ur',
    slug: 'khaddar-suit-d8da682d',
  });
  assert.equal(parseProductPath('/product/'), null);
  assert.equal(parseProductPath('/product/foo/bar'), null);
  assert.equal(parseProductPath('/product/bad--slug'), null);
  assert.equal(parseProductPath('/product/invalid_slug!'), null);
  assert.equal(parseProductPath('/shop'), null);
});

test('findMatchingActiveProduct matches computed buildProductSlug and raw ID', () => {
  const rows = [
    {
      id: 'd8da682d-1111-2222-3333-444455556666',
      title: 'Khaddar Suit',
      description: 'Warm winter suit',
      price: 4500,
      cover_image: 'https://example.supabase.co/storage/v1/object/public/p/1.jpg',
      categories: { name: 'Unstitched' },
    },
  ];

  const expectedSlug = buildProductSlugEdge('Khaddar Suit', rows[0].id);
  assert.equal(expectedSlug, 'khaddar-suit-d8da682d');
  assert.equal(findMatchingActiveProduct(rows, expectedSlug)?.id, rows[0].id);
  assert.equal(findMatchingActiveProduct(rows, 'non-existent-slug'), null);
});

test('buildProductHeadHtml escapes HTML and injectHeadIntoTemplate injects cleanly', () => {
  const head = buildProductHeadHtml(
    {
      id: 'd8da682d',
      title: 'Men\'s "Winter" <Coat>',
      description: 'Soft fabric <script>alert(1)</script>',
      price: 5500,
      cover_image: 'https://abc.supabase.co/coat.jpg',
      categories: { name: 'Jackets' },
    },
    'mens-winter-coat-d8da682d',
    'https://cinematicartstore.netlify.app',
    'en'
  );
  assert.ok(!head.includes('<script>alert(1)</script>'));
  assert.ok(head.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(head.includes('https://cinematicartstore.netlify.app/product/mens-winter-coat-d8da682d'));

  const out = injectHeadIntoTemplate(
    '<!doctype html><html lang="en" dir="ltr"><head><!--app-head-start--><title>Default</title><!--app-head-end--></head><body></body></html>',
    head,
    'ur'
  );
  assert.ok(out.includes('<html lang="ur" dir="rtl">'));
  assert.ok(!out.includes('<title>Default</title>'));
});

test('productGuard returns 404 for malformed slug without hitting Supabase', async () => {
  const res = await productGuard(
    new Request('https://cinematicartstore.netlify.app/product/bad..slug'),
    {
      next: async () => new Response('ok', { status: 200 }),
      rewrite: async () => new Response('<html>404 Not Found</html>', { status: 200 }),
    }
  );
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
});
