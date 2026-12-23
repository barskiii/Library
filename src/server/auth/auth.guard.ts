import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';
import { AppRole, AuthUser } from '../../types/library';
import { AuthService } from './auth.service';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function assertRoles(req: AuthenticatedRequest, allowed: AppRole[]): AuthUser {
  const user = req.user;
  if (!user) {
    throw new ForbiddenException('Access denied.');
  }
  if (!allowed.includes(user.role)) {
    throw new ForbiddenException('You do not have permission to perform this action.');
  }
  return user;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    req.user = await this.authService.authenticateBearer(req.headers.authorization);
    return true;
  }
}
