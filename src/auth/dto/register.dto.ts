// Data Transfer Object for user registration request validation
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Trim } from '../../common/trim.decorator';

// Letters from any language, plus spaces, apostrophes, hyphens and full stops
const NAME_PATTERN = /^\p{L}[\p{L}\p{M} '\u2019.-]*$/u;

/**
 * RegisterDto validates the registration request body
 * Contains email and password fields with validation rules
 */
export class RegisterDto {
  @Trim()
  @IsString()
  @MinLength(2, { message: 'First name is too short' })
  @MaxLength(55, { message: 'First name is too long' })
  @Matches(NAME_PATTERN, {
    message:
      'First name can only contain letters, spaces, apostrophes, hyphens and full stops',
  })
  firstName: string;

  @Trim()
  @IsString()
  @MinLength(2, { message: 'Last name is too short' })
  @MaxLength(55, { message: 'Last name is too long' })
  @Matches(NAME_PATTERN, {
    message:
      'Last name can only contain letters, spaces, apostrophes, hyphens and full stops',
  })
  lastName: string;

  /**
   * User email address
   * Must be a valid email format
   */
  @IsEmail({}, { message: 'Invalid email address' })
  email: string;

  /**
   * User password
   * Must be at least 8 characters long
   * Additional strength validation is performed in AuthService
   */
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  password: string;
}
