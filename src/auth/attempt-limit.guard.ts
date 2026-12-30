// Guard that limits how often one visitor can try to log in or register
import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Request } from 'express';

/**
 * AttemptLimitGuard counts attempts per visitor address and returns 429 over the limit.
 * The limit itself is set in AuthModule.
 *
 * On Render every request arrives through Cloudflare, so request.ip is the proxy's
 * address. Cloudflare puts the visitor's address in CF-Connecting-IP. X-Forwarded-For
 * is not used because visitors can add fake addresses to it.
 */
@Injectable()
export class AttemptLimitGuard extends ThrottlerGuard {
  protected getTracker(request: Request): Promise<string> {
    const visitor = request.headers['cf-connecting-ip'] ?? request.ip;
    return Promise.resolve(String(visitor));
  }
}
