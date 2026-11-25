import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Serves the Vercel functions in /api during `npm run dev`, so the same
 * handlers run locally and in production and API keys never reach the browser.
 */
function vercelApiDev(): Plugin {
  return {
    name: 'medping-vercel-api-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/')) return next();
        const file = path.join(server.config.root, `${url.pathname.replace(/\/$/, '')}.ts`);
        if (!existsSync(file)) return next();

        let raw = '';
        for await (const chunk of req) raw += chunk;
        const request = Object.assign(req, {
          body: raw && req.headers['content-type']?.includes('application/json') ? JSON.parse(raw) : raw || undefined,
        });
        try {
          const mod = await server.ssrLoadModule(file);
          await mod.default(request, res);
        } catch (err) {
          server.config.logger.error(String(err));
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'Dev API error' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make .env values (without the VITE_ prefix) visible to the API handlers only.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [react(), tailwindcss(), vercelApiDev()],
  };
});
