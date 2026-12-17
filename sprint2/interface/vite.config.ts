import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  base: './',
  publicDir: '.generated-public',
  server: {
    host: '127.0.0.1',
    fs: {
      strict: true,
      allow: [root],
      deny: [
        '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
        '**/visualization/examples/private/**', '**/reliance.json', '**/reliance.schema.json',
        '**/explanation-authoring/**',
      ],
    },
  },
  preview: { host: '127.0.0.1' },
});
