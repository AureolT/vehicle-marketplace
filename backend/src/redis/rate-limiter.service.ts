import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from './redis.constants.js';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const redisKey = `ratelimit:${key}`;
    const results = await this.redis
      .multi()
      .incr(redisKey)
      .expire(redisKey, windowSeconds, 'NX')
      .ttl(redisKey)
      .exec();
    const count = Number(results?.[0]?.[1]);
    const ttl = Number(results?.[2]?.[1]);
    if (count <= limit) return { allowed: true, retryAfterSeconds: 0 };
    return { allowed: false, retryAfterSeconds: Math.max(ttl, 1) };
  }

  async isExhausted(key: string, limit: number): Promise<RateLimitResult> {
    const redisKey = `ratelimit:${key}`;
    const [count, ttl] = await Promise.all([this.redis.get(redisKey), this.redis.ttl(redisKey)]);
    if (Number(count ?? 0) < limit) return { allowed: true, retryAfterSeconds: 0 };
    return { allowed: false, retryAfterSeconds: Math.max(ttl, 1) };
  }

  async reset(key: string): Promise<void> {
    await this.redis.del(`ratelimit:${key}`);
  }

  async cooldown(key: string, seconds: number): Promise<RateLimitResult> {
    const redisKey = `cooldown:${key}`;
    const set = await this.redis.set(redisKey, '1', 'EX', seconds, 'NX');
    if (set === 'OK') return { allowed: true, retryAfterSeconds: 0 };
    return { allowed: false, retryAfterSeconds: Math.max(await this.redis.ttl(redisKey), 1) };
  }
}
