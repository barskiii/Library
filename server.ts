import 'reflect-metadata';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/server/app.module';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  const nestApp = await NestFactory.create(AppModule, {
    logger: ['error', 'warn'],
  });

  const expressApp = nestApp.getHttpAdapter().getInstance() as express.Express;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    expressApp.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      return vite.middlewares(req, res, next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const staticMiddleware = express.static(distDir);

    expressApp.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      return staticMiddleware(req, res, () => {
        const indexFile = path.join(distDir, 'index.html');
        if (fs.existsSync(indexFile)) {
          return res.sendFile(indexFile);
        }
        return next();
      });
    });
  }

  await nestApp.init();

  const port = Number(process.env.PORT) || 3000;
  await nestApp.listen(port, '0.0.0.0');
  console.log(`Athenaeum NestJS server running on http://0.0.0.0:${port}`);
}

bootstrap().catch((err) => {
  console.error('Failed to start NestJS server:', err);
  process.exit(1);
});
