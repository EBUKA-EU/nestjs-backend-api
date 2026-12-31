// JWT strategy for Passport authentication - validates JWT tokens from requests
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from './user.schema';

interface JwtPayload {
  sub: string;
}

/**
 * JwtStrategy implements Passport's JWT authentication strategy
 * Extracts JWT tokens from the Authorization header and validates them
 * Used by JwtAuthGuard to protect routes that require authentication
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  /**
   * Constructor configures the JWT strategy with extraction method and secret
   * @param {ConfigService} configService - Service to access environment variables
   * @param {Model<User>} userModel - Used to look up the user on each request
   */
  constructor(
    configService: ConfigService,
    @InjectModel(User.name) private userModel: Model<User>,
  ) {
    // Retrieve JWT secret from environment variables
    const secret = configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error('JWT_SECRET is not defined');
    }

    // Call parent constructor with Passport JWT configuration
    super({
      // Extract JWT from "Authorization: Bearer <token>" header
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      // Do not ignore expired tokens - throw error if token is expired
      ignoreExpiration: false,
      // Secret key used to verify the JWT signature
      secretOrKey: secret,
    });
  }

  /**
   * Validate method is called after JWT has been successfully verified
   * Loads the user, so a role change or a deleted account takes effect at once
   * instead of when the token expires
   *
   * @param {JwtPayload} payload - The decoded JWT payload containing the user id
   * @returns {Promise<Object | null>} User attached to the request, or null (401) if the account is gone
   */
  async validate(payload: JwtPayload): Promise<object | null> {
    const user = await this.userModel
      .findById(payload.sub, 'email role')
      .exec();
    return user && { userId: user.id, email: user.email, role: user.role };
  }
}
