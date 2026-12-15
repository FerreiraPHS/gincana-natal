import { defineConfig } from 'astro/config';
const cloudflare = process.env.BUILD_TARGET === 'cloudflare';
export default defineConfig({ site: cloudflare ? undefined : 'https://ferreiraphs.github.io', base: cloudflare ? '/' : '/gincana-natal' });
