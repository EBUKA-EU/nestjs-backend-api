// Guard for public routes that return extra data to logged-in users
import { ExecutionContext, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from './jwt-auth.guard';

/**
 * OptionalJwtAuthGuard lets visitors through without a token.
 * If a token is sent it must be valid, so an expired login gets a 401
 * instead of silently receiving only the public data.
 */
@Injectable()
export class OptionalJwtAuthGuard extends JwtAuthGuard {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    return request.headers.authorization ? super.canActivate(context) : true;
  }
}
