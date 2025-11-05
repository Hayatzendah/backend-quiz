import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { DbInspectorController } from './db-inspector.controller';
import { DbInspectorService } from './db-inspector.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    AuthModule,
    ThrottlerModule.forRoot([
      {
        ttl: 10000, // 10 seconds
        limit: 10, // 10 requests per 10 seconds
      },
    ]),
  ],
  controllers: [DbInspectorController],
  providers: [DbInspectorService],
})
export class DbInspectorModule {}




