import { defineConfig } from 'vitest/config';

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ');

export default defineConfig({
  base: './',
  plugins: [{
    // Build only: the dev server needs inline scripts and a websocket for HMR.
    name: 'huzme-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  }],
  build: { target: 'es2020', modulePreload: { polyfill: false } },
  // Many chambers are generated and solved in some tests; CI machines need several times longer than a laptop.
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 60_000 },
});
