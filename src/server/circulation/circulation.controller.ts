import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { assertRoles, AuthenticatedRequest, AuthGuard } from '../auth/auth.guard';
import { CirculationService, HistoryQueryDto } from './circulation.service';

@Controller('api')
@UseGuards(AuthGuard)
export class CirculationController {
  constructor(
    @Inject(CirculationService) private readonly circulationService: CirculationService
  ) {}

  @Get('state')
  async getState(@Req() req: AuthenticatedRequest) {
    return this.circulationService.getStateForUser(req.user!);
  }

  @Get('history')
  async getHistory(
    @Req() req: AuthenticatedRequest,
    @Query() query: HistoryQueryDto
  ) {
    return this.circulationService.getPaginatedHistory(req.user!, query);
  }

  @Get('history/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="athenaeum-circulation-history.csv"')
  async exportHistory(@Req() req: AuthenticatedRequest) {
    assertRoles(req, ['librarian', 'admin']);
    return this.circulationService.exportHistoryCsv();
  }

  @Post('rentals/request')
  async requestRent(
    @Req() req: AuthenticatedRequest,
    @Body() body: { studentId?: string; bookId?: string }
  ) {
    const user = req.user!;
    const targetStudentId =
      user.role === 'student' ? user.studentId : body.studentId;
    if (!targetStudentId) {
      throw new BadRequestException('Student profile is required to request a loan.');
    }
    const res = await this.circulationService.requestRent(
      targetStudentId,
      body.bookId ?? ''
    );
    return { ok: true, ...res };
  }

  @Post('rentals/:id/return')
  async returnStudentItem(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { type?: 'active' | 'pending' }
  ) {
    const user = req.user!;
    const res = await this.circulationService.returnStudentItem(
      id,
      body.type ?? 'active',
      user.role === 'student' ? user.studentId : undefined
    );
    return { ok: true, ...res };
  }

  @Post('loans/:id/renew')
  async renewLoan(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    const user = req.user!;
    const res = await this.circulationService.renewLoan(
      id,
      user.role === 'student' ? user.studentId : undefined
    );
    return { ok: true, ...res };
  }

  @Post('waitlist')
  async joinWaitlist(
    @Req() req: AuthenticatedRequest,
    @Body() body: { studentId?: string; bookId?: string }
  ) {
    const user = req.user!;
    const targetStudentId =
      user.role === 'student' ? user.studentId : body.studentId;
    if (!targetStudentId) {
      throw new BadRequestException('Student profile is required to join waitlist.');
    }
    const res = await this.circulationService.joinWaitlist(
      targetStudentId,
      body.bookId ?? ''
    );
    return { ok: true, ...res };
  }

  @Delete('waitlist/:id')
  async leaveWaitlist(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    const user = req.user!;
    const res = await this.circulationService.leaveWaitlist(
      id,
      user.role === 'student' ? user.studentId : undefined
    );
    return { ok: true, ...res };
  }

  @Post('requests/:id/approve')
  async approveRequest(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string
  ) {
    assertRoles(req, ['librarian', 'admin']);
    const res = await this.circulationService.approveRequest(id);
    return { ok: true, ...res };
  }

  @Post('requests/:id/decline')
  async declineRequest(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string
  ) {
    assertRoles(req, ['librarian', 'admin']);
    const res = await this.circulationService.declineRequest(id);
    return { ok: true, ...res };
  }

  @Post('loans/:id/confirm-return')
  async confirmLoanReturn(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string
  ) {
    assertRoles(req, ['librarian', 'admin']);
    const res = await this.circulationService.confirmLoanReturn(id);
    return { ok: true, ...res };
  }

  @Post('circulation/reminders')
  async sendDueReminders(@Req() req: AuthenticatedRequest) {
    assertRoles(req, ['librarian', 'admin']);
    const res = await this.circulationService.sendDueReminders();
    return { ok: true, ...res };
  }

  @Post('admin/manual-rent')
  async issueManualRent(
    @Req() req: AuthenticatedRequest,
    @Body() body: { studentId?: string; bookId?: string }
  ) {
    assertRoles(req, ['admin']);
    const res = await this.circulationService.issueManualRent(
      body.studentId ?? '',
      body.bookId ?? ''
    );
    return { ok: true, ...res };
  }

  @Post('admin/manual-return')
  async markManualReturned(
    @Req() req: AuthenticatedRequest,
    @Body() body: { studentId?: string; bookId?: string }
  ) {
    assertRoles(req, ['admin']);
    const res = await this.circulationService.markManualReturned(
      body.studentId ?? '',
      body.bookId ?? ''
    );
    return { ok: true, ...res };
  }

  @Post('admin/reset')
  async resetDemoData(@Req() req: AuthenticatedRequest) {
    assertRoles(req, ['admin']);
    const res = await this.circulationService.resetDemoData();
    return { ok: true, ...res };
  }
}
