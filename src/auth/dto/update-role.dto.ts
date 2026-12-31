// Data Transfer Object for changing a user's role
import { IsEnum } from 'class-validator';
import { Role } from '../roles.enum';

export class UpdateRoleDto {
  @IsEnum(Role, { message: 'Role must be "user" or "admin"' })
  role: Role;
}
