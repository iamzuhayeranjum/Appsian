import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { mountResourceBackendRoutes } from '../serverApp.ts';

let cachedIndexHtml: string | null = null;

function createVercelApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Restore original rewritten path & query params from vercel.json ?__route=...
  app.use((req: Request, _res: Response, next: NextFunction) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const rewrittenRoute = urlObj.searchParams.get('__route');
      if (rewrittenRoute && rewrittenRoute.startsWith('/')) {
        urlObj.searchParams.delete('__route');
        const remainingQs = urlObj.searchParams.toString();
        req.url = remainingQs ? `${rewrittenRoute}?${remainingQs}` : rewrittenRoute;
      }
    } catch {
      // Keep original URL
    }
    next();
  });

  mountResourceBackendRoutes(app, {
    resolveHtmlTemplate: async (req: Request) => {
      const distPath = path.resolve(process.cwd(), 'dist', 'index.html');
      if (fs.existsSync(distPath)) {
        return fs.readFileSync(distPath, 'utf8');
      }
      if (cachedIndexHtml) return cachedIndexHtml;

      const protoHeader = req.headers['x-forwarded-proto'];
      const proto =
        typeof protoHeader === 'string' && protoHeader.trim()
          ? protoHeader.split(',')[0].trim()
          : 'https';
      const host = req.get('host');
      if (!host) return null;

      try {
        const res = await fetch(`${proto}://${host}/index.html`);
        if (!res.ok) return null;
        const html = await res.text();
        if (html && html.includes('<html')) {
          cachedIndexHtml = html;
          return html;
        }
      } catch {
        return null;
      }
      return null;
    },
  });

  // Fallback for /resources/:slug when template isn't resolved
  app.use((_req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next();
    if (cachedIndexHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(cachedIndexHtml);
    }
    return res.status(404).send('Not found');
  });

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    console.error('[vercel-api] Error:', err);
    if (req.url.startsWith('/api')) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Internal server error',
      });
    }
    return res.status(500).send('Internal server error');
  });

  return app;
}

const app = createVercelApp();

export default function handler(req: any, res: any) {
  return app(req, res);
}
