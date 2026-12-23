import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { assertRoles, AuthenticatedRequest, AuthGuard } from './auth.guard';
import {
  AuthService,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  UpdateUserRoleDto,
  VerifyEmailDto,
} from './auth.service';

@Controller('api')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post('auth/login')
  async login(@Body() body: LoginDto) {
    const result = await this.authService.login(body);
    return { ok: true, ...result };
  }

  @Post('auth/register')
  async register(@Body() body: RegisterDto) {
    const result = await this.authService.register(body);
    return { ok: true, ...result };
  }

  @Post('auth/verify-email')
  async verifyEmail(@Body() body: VerifyEmailDto) {
    const result = await this.authService.verifyEmail(body);
    return { ok: true, ...result };
  }

  @Post('auth/resend-verification')
  async resendVerification(@Body() body: ResendVerificationDto) {
    const result = await this.authService.resendVerification(body);
    return { ok: true, ...result };
  }

  @Post('auth/forgot-password')
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    const result = await this.authService.forgotPassword(body);
    return { ok: true, ...result };
  }

  @Post('auth/reset-password')
  async resetPassword(@Body() body: ResetPasswordDto) {
    const result = await this.authService.resetPassword(body);
    return { ok: true, ...result };
  }

  @Get('auth/me')
  @UseGuards(AuthGuard)
  me(@Req() req: AuthenticatedRequest) {
    return { user: req.user };
  }

  @Get('admin/users')
  @UseGuards(AuthGuard)
  async listUsers(@Req() req: AuthenticatedRequest) {
    assertRoles(req, ['admin']);
    const users = await this.authService.listAllUsers();
    return { users };
  }

  @Post('admin/users/:id/approve')
  @UseGuards(AuthGuard)
  async approveUser(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    assertRoles(req, ['admin']);
    const result = await this.authService.approveUser(id);
    return { ok: true, ...result };
  }

  @Post('admin/users/:id/reject')
  @UseGuards(AuthGuard)
  async rejectUser(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    assertRoles(req, ['admin']);
    const result = await this.authService.rejectUser(id);
    return { ok: true, ...result };
  }

  @Post('admin/users/:id/suspend')
  @UseGuards(AuthGuard)
  async suspendUser(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    assertRoles(req, ['admin']);
    const result = await this.authService.suspendUser(id, req.user!.id);
    return { ok: true, ...result };
  }

  @Post('admin/users/:id/reactivate')
  @UseGuards(AuthGuard)
  async reactivateUser(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    assertRoles(req, ['admin']);
    const result = await this.authService.reactivateUser(id);
    return { ok: true, ...result };
  }

  @Patch('admin/users/:id/role')
  @UseGuards(AuthGuard)
  async updateUserRole(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: UpdateUserRoleDto
  ) {
    assertRoles(req, ['admin']);
    const result = await this.authService.updateUserRole(
      id,
      body.role ?? '',
      req.user!.id
    );
    return { ok: true, ...result };
  }
}
