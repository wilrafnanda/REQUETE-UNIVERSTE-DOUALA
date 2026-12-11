import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { formatErrorResponse } from './errors.ts';
import { openApiSpec } from './openapi.ts';
import authRoutes from './routes/auth.routes.ts';
import requestsRoutes, { attachmentsRouter } from './routes/requests.routes.ts';
import workflowsRoutes from './routes/workflows.routes.ts';
import adminRoutes from './routes/admin.routes.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers compatible with AI Studio iframe & Swagger UI
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    }),
  );

  // Strict origin CORS (reflect allowed origin or same-origin only, never wildcard with credentials)
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const appUrl = process.env['APP_URL'];
        const allowed = new Set<string>([
          'http://localhost:3000',
          'http://127.0.0.1:3000',
        ]);
        if (appUrl) {
          try {
            allowed.add(new URL(appUrl).origin);
          } catch {
            // ignore malformed APP_URL
          }
        }
        if (
          allowed.has(origin) ||
          origin.endsWith('.run.app') ||
          origin.endsWith('.aistudio.google.com')
        ) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // OpenAPI Docs
  app.get('/api/docs.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Versioned REST API
  const v1 = express.Router();
  v1.use('/auth', authRoutes);
  v1.use('/requests', requestsRoutes);
  v1.use('/attachments', attachmentsRouter);
  v1.use('/', workflowsRoutes);
  v1.use('/', adminRoutes);

  app.use('/api/v1', v1);

  // Unknown API routes -> 404 JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route API introuvable.',
      },
    });
  });

  // Global error handler
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const formatted = formatErrorResponse(err);
      if (formatted.statusCode >= 500) {
        console.error('Unhandled API error:', err);
      }
      res.status(formatted.statusCode).json(formatted.body);
    },
  );

  return app;
}
