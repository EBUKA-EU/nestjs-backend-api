import { INestApplication, ValidationPipe } from '@nestjs/common';

/**
 * Applies the CORS and validation settings.
 * Shared by main.ts and the end-to-end tests, so tests run with the real settings.
 */
export function configureApp(app: INestApplication): void {
  // Websites allowed to call this API from a browser
  app.enableCors({
    origin: [
      'http://localhost:5173', // Vite dev server
      'http://127.0.0.1:5173',
      'https://langlocalhub.netlify.app',
      'https://interpreterhub.netlify.app',
    ],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Authorization',
    credentials: true,
  });

  // Validate every incoming request against its DTO
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip away any properties not in the DTO
      forbidNonWhitelisted: true, // Throw error if non-whitelisted properties are provided
      transform: true, // Automatically transform plain objects to DTO instances
      transformOptions: {
        enableImplicitConversion: false, // Do not automatically convert types (strict mode)
      },
    }),
  );
}
