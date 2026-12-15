import { defineConfig } from 'astro/config';
const cloudflare = process.env.BUILD_TARGET === 'cloudflare';
export default defineConfig({ site: cloudflare ? 'https://gincana.aiblackops.com.br' : 'https://ferreiraphs.github.io', base: cloudflare ? '/' : '/gincana-natal' });
