import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApp } from './server/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  if (path.extname(__filename) === '.js') process.env.NODE_ENV = 'production';
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const staticDir = path.join(__dirname, 'client');
    app.use(express.static(staticDir));
    app.get('*', (req, res) => {
      if (req.path.split('/').some(segment => segment.startsWith('.')) || path.extname(req.path) || !req.accepts('html')) {
        res.sendStatus(404);
        return;
      }
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Nirnay AI server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Nirnay AI server:', err);
  process.exit(1);
});
