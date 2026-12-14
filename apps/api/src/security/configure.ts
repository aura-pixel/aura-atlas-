import type { Actor } from './access';
import { Logger, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerStorage } from '@nestjs/throttler';
import helmet from 'helmet';
import type { Request, Response, NextFunction } from 'express';
import { json } from 'express';
import { JwtStrategy, sessionToken } from '../auth/strategies/jwt.strategy';

const learningJsonErrors = new Map([
  [400, 'El contenido JSON de la lectura no es válido.'],
  [413, 'El contenido de la lectura supera el límite de 10 MB.'],
  [415, 'La codificación de la lectura no es compatible.'],
]);

export function configureSecurity(app: NestExpressApplication) {
  const frontendOrigin = new URL(
    process.env.FRONTEND_URL || 'http://localhost:3001',
  ).origin;
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
      throw new Error('JWT_SECRET debe tener al menos 32 caracteres.');
    if (!process.env.FRONTEND_URL?.startsWith('https://'))
      throw new Error('FRONTEND_URL debe usar HTTPS en producción.');
    if (!process.env.SMTP_URL || !process.env.MAIL_FROM)
      new Logger('EmailVerification').warn(
        'El envío de verificaciones está pendiente de configurar SMTP_URL y MAIL_FROM.',
      );
  }
  app.disable('x-powered-by');
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: [frontendOrigin],
          sandbox: ['allow-same-origin'],
        },
      },
    }),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.on('finish', () => {
      if (
        !['GET', 'HEAD', 'OPTIONS'].includes(req.method) ||
        [401, 403].includes(res.statusCode)
      ) {
        new Logger('SecurityAudit').log(
          JSON.stringify({
            method: req.method,
            route:
              (req.route as { path?: string } | undefined)?.path || 'unknown',
            status: res.statusCode,
            userId: (req as Request & { user?: Actor }).user?.id || null,
          }),
        );
      }
    });
    // Cookie-authenticated browser mutations must originate from the configured web app.
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (!req.headers.authorization ||
        req.headers.cookie?.includes('atlas_session='))
    ) {
      const origin = req.headers.origin;
      if (origin !== frontendOrigin) {
        res.status(403).json({ message: 'Origen no permitido.' });
        return;
      }
    }
    next();
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validationError: { target: false, value: false },
    }),
  );
  const learningJson = json({ limit: '10mb', inflate: false });
  const activeLearningBodies = new Set<string>();
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (
      req.method !== 'PATCH' ||
      !/^\/hypertexts\/[^/]+\/topics\/[^/]+\/content\/?$/i.test(req.path)
    ) {
      return next();
    }

    const token = sessionToken(req);
    const payload = token && await app.get(JwtService)
      .verifyAsync<{ sub?: unknown; jti?: unknown }>(token, {
        algorithms: ['HS256'],
      })
      .catch(() => null);
    if (!payload) throw new UnauthorizedException();
    const { id } = await app.get(JwtStrategy).validate(payload);
    if (res.destroyed) return;
    if (!req.is('application/json')) {
      res.status(415).json({ message: 'Se requiere contenido JSON.' });
      return;
    }
    const budget = await app.get<ThrottlerStorage>(ThrottlerStorage).increment(
      `learning-body:${id}`,
      60_000,
      30,
      0,
      'learning-body',
    );
    if (res.destroyed) return;
    if (budget.isBlocked) {
      res.setHeader('Retry-After', String(budget.timeToBlockExpire));
      res.status(429).json({
        message: 'Se alcanzó el límite de guardados. Intenta de nuevo.',
      });
      return;
    }
    if (activeLearningBodies.size >= 4 || activeLearningBodies.has(id)) {
      res.setHeader('Retry-After', '2');
      res.status(429).json({
        message: 'Hay lecturas guardándose. Intenta de nuevo.',
      });
      return;
    }

    activeLearningBodies.add(id);
    const timer = setTimeout(() => req.destroy(), 20_000);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      clearTimeout(timer);
      res.off('close', release);
      activeLearningBodies.delete(id);
    };
    res.once('close', release);
    learningJson(req, res, (error?: unknown) => {
      release();
      if (res.destroyed) return;
      const status = (error as { status?: number } | undefined)?.status;
      const message = status && learningJsonErrors.get(status);
      if (status && message) {
        res.status(status).json({ message });
        return;
      }
      next(error);
    });
  });
  app.enableCors({
    origin: frontendOrigin,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
}
