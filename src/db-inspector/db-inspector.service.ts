import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { QueryDto } from './dto/query.dto';
import { SampleDto } from './dto/sample.dto';
import { parseJsonSafely } from './utils/query-parser.util';

interface CollectionInfo {
  name: string;
  count: number;
  size?: number | null;
}

interface CollectionStats {
  name: string;
  count: number;
  storageSize: number;
  avgObjSize: number;
  capped: boolean;
}

interface FindResult {
  page: number;
  limit: number;
  total: number;
  items: any[];
}

@Injectable()
export class DbInspectorService {
  constructor(@InjectConnection() private connection: Connection) {}

  private getDb() {
    const db = this.connection.db;
    if (!db) {
      throw new BadRequestException('Database connection not available');
    }
    return db;
  }

  async getCollections(): Promise<CollectionInfo[]> {
    const db = this.getDb();
    const collections = await db.listCollections().toArray();

    const result: CollectionInfo[] = [];

    for (const collectionInfo of collections) {
      const collectionName = collectionInfo.name;
      const collection = db.collection(collectionName);

      let count = 0;
      let size: number | null = null;

      try {
        // Try to get count from estimated document count (faster)
        count = await collection.estimatedDocumentCount();
      } catch (error) {
        // If that fails, try countDocuments
        try {
          count = await collection.countDocuments();
        } catch {
          count = 0;
        }
      }

      // Try to get size from stats if available
      try {
        const statsResult = await db.command({ collStats: collectionName });
        size = (statsResult as any).size || null;
      } catch {
        size = null;
      }

      result.push({
        name: collectionName,
        count,
        size,
      });
    }

    return result;
  }

  async getIndexes(collectionName: string): Promise<any[]> {
    const db = this.getDb();
    const collection = db.collection(collectionName);

    // Check if collection exists
    const collections = await db.listCollections({ name: collectionName }).toArray();
    if (collections.length === 0) {
      throw new NotFoundException(`Collection '${collectionName}' not found`);
    }

    try {
      const indexes = await collection.indexes();
      return indexes;
    } catch (error) {
      throw new BadRequestException(`Failed to get indexes: ${error.message}`);
    }
  }

  async getStats(collectionName: string): Promise<CollectionStats> {
    const db = this.getDb();

    // Check if collection exists
    const collections = await db.listCollections({ name: collectionName }).toArray();
    if (collections.length === 0) {
      throw new NotFoundException(`Collection '${collectionName}' not found`);
    }

    try {
      const statsResult = await db.command({ collStats: collectionName });
      const stats = statsResult as any;
      return {
        name: collectionName,
        count: stats.count || 0,
        storageSize: stats.storageSize || 0,
        avgObjSize: stats.avgObjSize || 0,
        capped: stats.capped || false,
      };
    } catch (error: any) {
      throw new BadRequestException(`Failed to get stats: ${error.message}`);
    }
  }

  async findDocuments(collectionName: string, queryDto: QueryDto): Promise<FindResult> {
    const db = this.getDb();
    const collection = db.collection(collectionName);

    // Check if collection exists
    const collections = await db.listCollections({ name: collectionName }).toArray();
    if (collections.length === 0) {
      throw new NotFoundException(`Collection '${collectionName}' not found`);
    }

    const page = queryDto.page || 1;
    const limit = Math.min(queryDto.limit || 25, 100);
    const skip = (page - 1) * limit;

    // Parse filter, projection, and sort safely
    const filter = parseJsonSafely<any>(queryDto.filter, 'filter') || {};
    const projection = parseJsonSafely<any>(queryDto.proj, 'projection');
    const sort = parseJsonSafely<any>(queryDto.sort, 'sort');

    try {
      // Get total count (capped at 50k for performance)
      let total = 0;
      try {
        const countResult = await collection.countDocuments(filter);
        total = Math.min(countResult, 50000);
      } catch {
        total = 0;
      }

      // Build query
      let query = collection.find(filter);

      if (projection) {
        query = query.project(projection);
      }

      if (sort) {
        query = query.sort(sort);
      }

      // Execute query with skip/limit and lean
      const items = await query.skip(skip).limit(limit).toArray();

      return {
        page,
        limit,
        total,
        items,
      };
    } catch (error) {
      throw new BadRequestException(`Query failed: ${error.message}`);
    }
  }

  async sampleDocuments(collectionName: string, sampleDto: SampleDto, projection?: any): Promise<any[]> {
    const db = this.getDb();
    const collection = db.collection(collectionName);

    // Check if collection exists
    const collections = await db.listCollections({ name: collectionName }).toArray();
    if (collections.length === 0) {
      throw new NotFoundException(`Collection '${collectionName}' not found`);
    }

    const size = Math.min(sampleDto.size || 20, 100);

    try {
      const pipeline: any[] = [
        {
          $sample: { size },
        },
      ];

      if (projection) {
        pipeline.push({
          $project: projection,
        });
      }

      const items = await collection.aggregate(pipeline).toArray();
      return items;
    } catch (error) {
      throw new BadRequestException(`Sampling failed: ${error.message}`);
    }
  }

  async getSchema(): Promise<any[]> {
    const models = this.connection.models;
    const result: any[] = [];

    for (const modelName in models) {
      const model = models[modelName] as Model<any>;
      const schema = model.schema;

      const schemaPaths: any = {};

      // Iterate through schema paths
      schema.eachPath((path: string) => {
        const pathObj = schema.path(path) as any;
        const defaultValue = pathObj.getDefault ? pathObj.getDefault() : undefined;
        schemaPaths[path] = {
          type: pathObj.instance || pathObj.constructor?.name || 'Mixed',
          required: pathObj.isRequired || false,
          default: defaultValue !== undefined ? defaultValue : undefined,
        };
      });

      result.push({
        modelName,
        collectionName: model.collection.name,
        schemaPaths,
      });
    }

    return result;
  }
}

