// Main entry point for the NestJS application
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

/**
 * Bootstrap function that initializes and starts the NestJS application
 */
async function bootstrap() {
  // Create the NestJS application instance with the root AppModule
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  // Start the application server on the port from environment variable or default to 3000
  await app.listen(process.env.PORT ?? 3000);
}

// Call the bootstrap function to start the application
void bootstrap();
