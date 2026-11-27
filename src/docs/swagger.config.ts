import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupSwagger(app: INestApplication): void {
  const publicDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
  const config = new DocumentBuilder()
    .setTitle('AI Academic Studio API')
    .setDescription(
      'Backend API for research, evidence extraction, and academic content generation.',
    )
    .setVersion('1.0')
    .addServer(
      publicDomain
        ? `https://${publicDomain}`
        : 'https://prezentation-ai-production.up.railway.app',
      'Production',
    )
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs-json',
    customSiteTitle: 'AI Academic Studio API Docs',
    swaggerOptions: { persistAuthorization: true },
  });
}
