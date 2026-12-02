import express from 'express';
import { existsSync } from 'fs';
import path from 'path';

export function createWebServer(apiApp: express.Express, options: { distDir?: string } = {}): express.Express {
  const distDir = options.distDir || path.resolve(process.cwd(), 'dist');
  const indexFile = path.join(distDir, 'index.html');
  const web = express();
  web.disable('x-powered-by');
  web.use(apiApp);
  web.all('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'Not found' });
  });
  web.get('/favicon.ico', (_req, res) => {
    res.redirect('/api/images/settings/systemFavicon');
  });

  if (existsSync(distDir)) {
    web.use('/assets', express.static(path.join(distDir, 'assets'), {
      immutable: true,
      maxAge: '1y',
    }));
    web.use(express.static(distDir, { index: false }));
    web.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(indexFile);
    });
  }

  return web;
}
