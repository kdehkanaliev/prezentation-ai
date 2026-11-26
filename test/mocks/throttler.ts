import { CanActivate, DynamicModule, Injectable, Module } from '@nestjs/common';

@Injectable()
export class ThrottlerGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

export function Throttle(): MethodDecorator & ClassDecorator {
  return () => undefined;
}

@Module({})
export class ThrottlerModule {
  static forRootAsync(_options: unknown): DynamicModule {
    return {
      module: ThrottlerModule,
    };
  }
}
