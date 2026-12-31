// Service that handles authentication business logic (registration and login)
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';

import { User } from './user.schema';
import { Role } from './roles.enum';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { isDuplicateKeyError } from '../common/is-duplicate-key-error';

/**
 * AuthService provides authentication business logic
 * Handles user registration, login, password validation, and JWT token generation
 */
@Injectable()
export class AuthService {
  // Constructor injecting MongoDB User model and JWT service
  constructor(
    @InjectModel(User.name) private userModel: Model<User>,
    private jwtService: JwtService,
  ) {}

  /**
   * Validates whether a password meets security requirements
   * Password must be at least 8 characters and contain:
   * - At least one lowercase letter
   * - At least one uppercase letter
   * - At least one digit
   * - At least one special character (anything except letters, digits and spaces)
   *
   * @param {string} password - The password to validate
   * @returns {boolean} True if password is strong, false otherwise
   */
  private isStrongPassword(password: string): boolean {
    const strongPasswordRegex =
      /^(?=.*\p{Ll})(?=.*\p{Lu})(?=.*\d)(?=.*[^\p{L}\p{M}\d\s]).{8,}$/u;
    return strongPasswordRegex.test(password);
  }

  /**
   * Registers a new user account
   * Validates email uniqueness, password strength, hashes password, and generates JWT token
   *
   * @param {RegisterDto} dto - Registration data containing first name, last name, email and password
   * @returns {Promise<Object>} Object containing success message and JWT token
   * @throws {ConflictException} If email is already in use
   * @throws {BadRequestException} If password is weak
   */
  async register(dto: RegisterDto): Promise<object> {
    const firstName = dto.firstName;
    const lastName = dto.lastName;

    // Normalize email: convert to lowercase and trim whitespace
    const email = dto.email.toLowerCase().trim();

    // Check if user with this email already exists
    const existingUser = await this.userModel.findOne({ email }).exec();
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Validate password meets security requirements
    if (!this.isStrongPassword(dto.password)) {
      throw new BadRequestException(
        'Password must be at least 8 characters long and include uppercase, lowercase, number, and special character',
      );
    }

    // Hash the password using bcrypt with 10 salt rounds for security
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    // Create new user document in MongoDB
    const newUser = await this.userModel
      .create({
        firstName,
        lastName,
        email,
        password: hashedPassword,
      })
      .catch((error: unknown) => {
        // Another request may have registered this email after the check above
        if (isDuplicateKeyError(error)) {
          throw new ConflictException('User with this email already exists');
        }
        throw error;
      });

    // Generate JWT token containing user ID, email, and role
    const token = await this.jwtService.signAsync({
      sub: newUser._id,
      email: newUser.email,
      role: newUser.role,
    });

    return {
      message: 'User registered successfully',
      token,
      role: newUser.role,
      user: {
        name: `${newUser.firstName} ${newUser.lastName}`,
        email: newUser.email,
      },
    };
  }

  /**
   * Authenticates a user and generates a JWT token
   * Validates email exists and password is correct
   *
   * @param {LoginDto} dto - Login data containing email and password
   * @returns {Promise<Object>} Object containing success message and JWT token
   * @throws {UnauthorizedException} If email not found or password is incorrect
   */
  async login(dto: LoginDto): Promise<object> {
    // Normalize email: convert to lowercase and trim whitespace
    const email = dto.email.toLowerCase().trim();

    // Find user by email
    const user = await this.userModel.findOne({ email }).exec();
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Compare provided password with hashed password stored in database
    const isPasswordValid = await bcrypt.compare(dto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Generate JWT token containing user ID, email, and role
    const token = await this.jwtService.signAsync({
      sub: user._id,
      email: user.email,
      role: user.role,
    });

    return {
      message: 'Login successful',
      token,
      role: user.role,
      user: {
        name: `${user.firstName} ${user.lastName}`,
        email: user.email,
      },
    };
  }

  /**
   * Retrieves all users from the database
   * Excludes password field from returned documents for security
   *
   * @returns {Promise<User[]>} Array of user documents without passwords
   */
  async findAllUsers(): Promise<User[]> {
    return this.userModel.find().select('-password').exec();
  }

  /**
   * Changes a user's role
   * Admins cannot change their own, so the last admin cannot lock everyone out
   *
   * @param {string} id - MongoDB ObjectId of the user to change
   * @param {Role} role - The new role
   * @param {string} currentUserId - The admin making the change
   * @returns {Promise<User>} Updated user document without the password
   * @throws {BadRequestException} If ID format is invalid
   * @throws {ForbiddenException} If admins try to change their own role
   * @throws {NotFoundException} If user not found
   */
  async updateUserRole(
    id: string,
    role: Role,
    currentUserId: string,
  ): Promise<User> {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('Invalid user id');
    }

    // Compared as ObjectIds, because the same id can be written in capitals
    if (new Types.ObjectId(id).equals(currentUserId)) {
      throw new ForbiddenException('You cannot change your own role');
    }

    const user = await this.userModel
      .findByIdAndUpdate(id, { $set: { role } }, { returnDocument: 'after' })
      .select('-password')
      .exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
