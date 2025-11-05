import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { DbInspectorService } from './db-inspector.service';
import { QueryDto } from './dto/query.dto';
import { SampleDto } from './dto/sample.dto';
import { ConfigService } from '@nestjs/config';
import { parseJsonSafely } from './utils/query-parser.util';

interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

@Controller('admin/db')
@UseGuards(JwtAuthGuard, RolesGuard, ThrottlerGuard)
@Roles('admin')
@Throttle({ default: { limit: 10, ttl: 10000 } })
export class DbInspectorController {
  private readonly isEnabled: boolean;

  constructor(
    private readonly dbInspectorService: DbInspectorService,
    private readonly configService: ConfigService,
  ) {
    this.isEnabled = this.configService.get<string>('ADMIN_INSPECTOR_ENABLED') === 'true';
  }

  private checkEnabled() {
    if (!this.isEnabled) {
      throw new NotFoundException();
    }
  }

  private success<T>(data: T): ApiResponse<T> {
    return { ok: true, data };
  }

  private error<T>(message: string): ApiResponse<T> {
    return { ok: false, error: message } as ApiResponse<T>;
  }

  @Get('collections')
  async getCollections(): Promise<ApiResponse<any[]>> {
    this.checkEnabled();
    try {
      const data = await this.dbInspectorService.getCollections();
      return this.success(data);
    } catch (error: any) {
      return this.error<any[]>(error.message);
    }
  }

  @Get('collections/:name/indexes')
  async getIndexes(@Param('name') name: string): Promise<ApiResponse<any[]>> {
    this.checkEnabled();
    try {
      const data = await this.dbInspectorService.getIndexes(name);
      return this.success(data);
    } catch (error: any) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      return this.error<any[]>(error.message);
    }
  }

  @Get('collections/:name/stats')
  async getStats(@Param('name') name: string): Promise<ApiResponse<any>> {
    this.checkEnabled();
    try {
      const data = await this.dbInspectorService.getStats(name);
      return this.success(data);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      return this.error(error.message);
    }
  }

  @Get('collections/:name/find')
  async findDocuments(
    @Param('name') name: string,
    @Query() queryDto: QueryDto,
  ): Promise<ApiResponse<any>> {
    this.checkEnabled();
    try {
      const data = await this.dbInspectorService.findDocuments(name, queryDto);
      return this.success(data);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      return this.error(error.message);
    }
  }

  @Post('collections/:name/sample')
  async sampleDocuments(
    @Param('name') name: string,
    @Body() sampleDto: SampleDto,
    @Query('proj') proj?: string,
  ): Promise<ApiResponse<any[]>> {
    this.checkEnabled();
    try {
      const projection = parseJsonSafely<any>(proj, 'projection');
      const data = await this.dbInspectorService.sampleDocuments(name, sampleDto, projection);
      return this.success(data);
    } catch (error: any) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      return this.error<any[]>(error.message);
    }
  }

  @Get('schema')
  async getSchema(): Promise<ApiResponse<any[]>> {
    this.checkEnabled();
    try {
      const data = await this.dbInspectorService.getSchema();
      return this.success(data);
    } catch (error: any) {
      return this.error<any[]>(error.message);
    }
  }
}

