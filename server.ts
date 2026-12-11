import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './src/server/app.ts';
import { runOverdueVerificationReminders } from './src/server/services/notification.service.ts';

const PORT = Number(process.env['PORT'] || 3000);

async function startServer() {
  const app = createApp();

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });

  // Scheduled reminder job for overdue teacher verification requests (every 60s)
  setInterval(() => {
    runOverdueVerificationReminders().catch((err) => {
      console.error('Overdue reminder job error:', err);
    });
  }, 60_000);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
