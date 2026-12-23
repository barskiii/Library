import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { assertRoles, AuthenticatedRequest, AuthGuard } from '../auth/auth.guard';
import { BookQueryDto, BooksService, SaveBookDto } from './books.service';

@Controller('api/books')
@UseGuards(AuthGuard)
export class BooksController {
  constructor(@Inject(BooksService) private readonly booksService: BooksService) {}

  @Get()
  async listBooks(@Query() query: BookQueryDto) {
    if (query.page || query.limit || query.search || query.subject || query.status) {
      return this.booksService.findPaginated(query);
    }
    const books = await this.booksService.findAll();
    return { books };
  }

  @Post()
  async createBook(
    @Req() req: AuthenticatedRequest,
    @Body() body: Partial<SaveBookDto>
  ) {
    assertRoles(req, ['admin']);
    const book = await this.booksService.create(body);
    return {
      ok: true,
      message: `Added "${book.title}" to catalog.`,
      book,
    };
  }

  @Patch(':id')
  async updateBook(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Partial<SaveBookDto>
  ) {
    assertRoles(req, ['admin']);
    const book = await this.booksService.update(id, body);
    return {
      ok: true,
      message: `Updated "${book.title}" in catalog.`,
      book,
    };
  }

  @Delete(':id')
  async deleteBook(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    assertRoles(req, ['admin']);
    const res = await this.booksService.remove(id);
    return { ok: true, ...res };
  }
}
