import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from './api/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envLocalPath = path.resolve(__dirname, '.env.local');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath });
}
dotenv.config();

function readCliArg(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === flag && args[i + 1]) {
      return args[i + 1];
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.slice(flag.length + 1);
    }
  }
  return undefined;
}

function resolvePort(): number {
  const cliPort = Number(readCliArg('--port') ?? readCliArg('-p'));
  if (Number.isInteger(cliPort) && cliPort > 0) {
    return cliPort;
  }

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const isDev = process.env.NODE_ENV !== 'production';
  if (Number.isInteger(envPort) && envPort > 0 && !(isDev && nginxPort > 0 && envPort === nginxPort)) {
    return envPort;
  }

  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  if (Number.isInteger(defaultAppPort) && defaultAppPort > 0) {
    return defaultAppPort;
  }
  return 3000;
}

const PORT = resolvePort();
const HOST = readCliArg('--host') || '0.0.0.0';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));
app.use('/api', apiRouter);

const SITEMAP_PATHS = [
  '/',
  '/apps',
  '/categories',
  '/collections',
  '/reviews',
  '/trending',
  '/alternatives',
  '/rankings',
  '/submit',
  '/members',
  '/about',
  '/contact',
  '/help',
  '/privacy',
  '/terms',
  '/categories/developer-tools',
  '/categories/desktop-apps',
  '/categories/ai-local-ml',
  '/categories/automation-ai-agents',
  '/categories/web-ui-frameworks',
  '/categories/mobile-cross-platform',
  '/categories/data-science-engineering',
  '/categories/databases-backend',
  '/categories/game-dev-3d-graphics',
  '/categories/creative-media',
  '/categories/cli-systems',
  '/categories/self-hosted',
  '/categories/security-privacy',
  '/categories/devops-cloud',
];

function resolvePublicOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const proto =
    (typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : req.protocol) || 'https';
  const host = req.get('host') || 'gitihub.vercel.app';
  return `${proto}://${host}`;
}

const ADS_TXT_CONTENT = 'google.com, pub-3176804811799989, DIRECT, f08c47fec0942fa0\n';

app.get('/ads.txt', (_req: Request, res: Response) => {
  res
    .status(200)
    .set('Cache-Control', 'public, max-age=3600')
    .type('text/plain; charset=utf-8')
    .send(ADS_TXT_CONTENT);
});

app.get('/robots.txt', (req: Request, res: Response) => {
  const origin = resolvePublicOrigin(req);
  res.type('text/plain; charset=utf-8').send(
    [
      'User-agent: *',
      'Allow: /',
      'Allow: /ads.txt',
      'Disallow: /api/',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /forgot-password',
      'Disallow: /reset-password',
      'Disallow: /dashboard',
      'Disallow: /profile',
      'Disallow: /settings',
      'Disallow: /my-apps',
      'Disallow: /library',
      'Disallow: /my-collections',
      'Disallow: /my-reviews',
      'Disallow: /my-achievements',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n')
  );
});

app.get('/sitemap.xml', (req: Request, res: Response) => {
  const origin = resolvePublicOrigin(req);
  const urls = SITEMAP_PATHS.map((routePath, idx) => {
    const priority = idx === 0 ? '1.0' : idx <= 8 ? '0.85' : '0.7';
    return `  <url><loc>${origin}${routePath}</loc><priority>${priority}</priority></url>`;
  }).join('\n');
  res
    .type('application/xml; charset=utf-8')
    .send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
    );
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : undefined,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`GitiStore/GitiHub server running on http://${HOST}:${PORT}`);
  });

  server.on('error', (err) => {
    console.error('Server listen error:', err);
    process.exit(1);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
