import { BadRequestException } from '@nestjs/common';

const FORBIDDEN_OPERATORS = ['$where', '$accumulator', '$function'];

export function parseJsonSafely<T>(jsonString: string | undefined, fieldName: string): T | undefined {
  if (!jsonString) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(jsonString);

    // Check for forbidden operators recursively
    const checkForForbiddenOperators = (obj: any): void => {
      if (typeof obj !== 'object' || obj === null) {
        return;
      }

      if (Array.isArray(obj)) {
        obj.forEach((item) => checkForForbiddenOperators(item));
        return;
      }

      for (const key in obj) {
        if (FORBIDDEN_OPERATORS.includes(key)) {
          throw new BadRequestException(`Forbidden operator '${key}' not allowed in ${fieldName}`);
        }
        checkForForbiddenOperators(obj[key]);
      }
    };

    checkForForbiddenOperators(parsed);

    return parsed as T;
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException(`Invalid JSON format in ${fieldName}: ${error.message}`);
  }
}




