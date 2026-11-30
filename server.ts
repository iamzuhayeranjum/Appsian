import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { mountResourceBackendRoutes } from './serverApp.ts';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  let viteServer: ViteDevServer | null = null;
  if (!IS_PROD) {
    viteServer = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
  }

  mountResourceBackendRoutes(app, {
    resolveHtmlTemplate: async (req: Request) => {
      const templatePath = IS_PROD
        ? path.resolve(process.cwd(), 'dist', 'index.html')
        : path.resolve(process.cwd(), 'index.html');
      if (!fs.existsSync(templatePath)) return null;
      let html = fs.readFileSync(templatePath, 'utf8');
      if (viteServer) {
        html = await viteServer.transformIndexHtml(req.originalUrl, html);
      }
      return html;
    },
  });

  if (viteServer) {
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] Unhandled error:', err);
    if (req.path.startsWith('/api')) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Internal server error',
      });
    }
    return res.status(500).send('Internal server error');
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Appsian server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
