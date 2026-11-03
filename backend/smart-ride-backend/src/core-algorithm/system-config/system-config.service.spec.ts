import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SystemConfigService } from './system-config.service.js';

describe('SystemConfigService', () => {
  let service: SystemConfigService;
  let mockPrisma: any;
  let mockConfig: any;

  beforeEach(() => {
    mockPrisma = {
      systemConfig: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        upsert: vi.fn(),
      },
    };

    mockConfig = {
      get: vi.fn((key: string, def?: any) => {
        if (key === 'REDIS_HOST') return 'localhost';
        if (key === 'REDIS_PORT') return 6379;
        return def;
      }),
    };

    service = new SystemConfigService(mockPrisma as any, mockConfig as any);
  });

  it('should return fallback seed value when DB returns null', async () => {
    mockPrisma.systemConfig.findUnique.mockResolvedValue(null);

    const val = await service.getConfig('DELTA_A_FACTOR');
    expect(val).toBe('1.0');
  });

  it('should parse number correctly with getNumber', async () => {
    mockPrisma.systemConfig.findUnique.mockResolvedValue({
      key: 'H_A_MIN',
      value: '45',
    });

    const num = await service.getNumber('H_A_MIN');
    expect(num).toBe(45);
  });

  it('should return default value for missing key', async () => {
    mockPrisma.systemConfig.findUnique.mockResolvedValue(null);

    const num = await service.getNumber('NON_EXISTENT_KEY', 99);
    expect(num).toBe(99);
  });

  it('should parse boolean values correctly', async () => {
    mockPrisma.systemConfig.findUnique.mockResolvedValue({
      key: 'ALLOW_CUSTOM_POINTS',
      value: 'true',
    });

    const isTrue = await service.getBoolean('ALLOW_CUSTOM_POINTS');
    expect(isTrue).toBe(true);
  });
});
