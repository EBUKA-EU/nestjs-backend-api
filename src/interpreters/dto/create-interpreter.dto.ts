// Data Transfer Objects for creating interpreters and related entities
import {
  IsString,
  IsArray,
  IsBoolean,
  IsDateString,
  ValidateNested,
  IsNumber,
  IsOptional,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsObject,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { Trim } from '../../common/trim.decorator';

// Accepts yes/no in any letter case and stores it in lowercase
const LowerCase = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

/**
 * LanguageDto represents a language pair the interpreter works with
 */
class LanguageDto {
  /**
   * The interpreter's native language
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  native: string;

  /**
   * The target language the interpreter translates/interprets into
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  target: string;
}

/**
 * AddressDto represents the physical address of an interpreter
 */
class AddressDto {
  /**
   * Country where the interpreter is located
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  country: string;

  /**
   * City where the interpreter is located
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  city: string;

  /**
   * Province/state where the interpreter is located
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  province: string;

  /**
   * Postal code where the interpreter is located
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  postal_code: string;
}

/**
 * BadgeDto represents a certification or achievement earned by an interpreter
 */
export class BadgeDto {
  /**
   * Name of the badge/certification
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  badge_name: string;

  /**
   * Optional date when the badge was attained (ISO 8601 format)
   * If not provided, will be set to current date when added
   */
  @IsOptional()
  @IsDateString()
  date_attained: string;
}

/**
 * PerformanceDto tracks quality metrics for an interpreter
 */
class PerformanceDto {
  /**
   * Professionalism rating (0-100)
   */
  @IsNumber()
  @Min(0)
  @Max(100)
  professionalism: number;

  /**
   * Accuracy rating for interpretations (0-100)
   */
  @IsNumber()
  @Min(0)
  @Max(100)
  accuracy: number;
}

/**
 * CallDto represents a single interpretation session/call
 */
export class CallDto {
  /**
   * Optional unique identifier for the call
   * If not provided, will be auto-generated
   */
  @IsOptional()
  @IsString()
  call_id?: string; 

  /**
   * Optional date when the call occurred (ISO 8601 format)
   * If not provided, will default to current date
   */
  @IsOptional()
  @IsDateString()
  call_date?: string; 

  /**
   * Unique identifier of the client who requested the interpretation
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  client_id: string;

  /**
   * Time when the call started (e.g., "09:30 AM")
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  start_time: string;

  /**
   * Duration of the call in minutes
   */
  @IsNumber()
  @Min(0)
  mins: number;

  /**
   * Rate charged per minute of interpretation
   */
  @IsNumber()
  @Min(0)
  rate_per_min: number;

  /**
   * Total payment amount for this call
   */
  @IsNumber()
  @Min(0)
  pay: number; 

  /**
   * Status of the call (e.g., "completed", "cancelled", "no-show")
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  status: string;

  /**
   * Whether the call is billable (yes/no)
   */
  @LowerCase()
  @IsIn(['yes', 'no'])
  billable: string;

  /**
   * Whether the call was dropped/disconnected (yes/no)
   */
  @LowerCase()
  @IsIn(['yes', 'no'])
  dropped: string;

  /**
   * Optional comments from the interpreter about the call
   */
  @IsOptional()
  @IsString()
  interpreter_comments?: string;

  /**
   * Optional feedback provided by the client
   */
  @IsOptional()
  @IsString()
  client_feedback?: string;

  /**
   * Optional rating given by the client (1-5)
   */
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(5)
  call_rating_by_client?: number;

  /**
   * Type of interpretation service (e.g., "video call", "phone call", "in-person")
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  service_type: string;
}


/**
 * CreateInterpreterDto validates the complete interpreter creation request
 * Contains all fields required to create a new interpreter document
 * Uses nested validation for related objects (Address, Languages, etc.)
 */
export class CreateInterpreterDto {
  /**
   * Optional unique interpreter ID
   * If provided, will be ignored (auto-generated during creation)
   */
  @IsOptional()
  @IsString()
  interpreter_id?: string;

  /**
   * Interpreter's first name
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  first_name: string;

  /**
   * Interpreter's last name
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  last_name: string;

  /**
   * Interpreter's email address (must be unique across all interpreters)
   */
  @IsString()
  @IsEmail()
  email: string;
  
  /**
   * Whether the interpreter is currently active/available for work
   */
  @IsBoolean()
  is_active: boolean;

  /**
   * Optional join date (ISO 8601 format)
   * If provided, will be ignored (auto-generated during creation)
   */
  @IsOptional()
  @IsDateString()
  date_joined: string;

  /**
   * Physical address of the interpreter
   * Nested object with full validation
   */
  @IsObject()
  @ValidateNested()
  @Type(() => AddressDto)
  address: AddressDto;

  /**
   * Type of interpreter (e.g., "certified", "freelance", "medical", "legal")
   */
  @Trim()
  @IsString()
  @IsNotEmpty()
  type: string;

  /**
   * Array of language pairs the interpreter works with
   * Each element validated as LanguageDto
   */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LanguageDto)
  languages: LanguageDto[];

  /**
   * Optional array of badges/certifications already earned
   * Each element validated as BadgeDto
   */
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BadgeDto)
  badges: BadgeDto[];

  /**
   * Performance metrics for the interpreter
   * Nested object with professionalism and accuracy ratings
   */
  @IsObject()
  @ValidateNested()
  @Type(() => PerformanceDto)
  performance: PerformanceDto;

  /**
   * Optional array of previous calls/sessions
   * Each element validated as CallDto
   */
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CallDto)
  calls: CallDto[]; 
}
