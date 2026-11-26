import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AUTH_CONFIG, authConfigProvider } from './auth.config';

@Module({
  imports: [ConfigModule],
  providers: [authConfigProvider],
  exports: [AUTH_CONFIG],
})
export class AuthConfigModule {}
