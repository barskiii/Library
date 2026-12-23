import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Book, BookStatus, BookSubject, PaginatedResponse } from '../../types/library';
import { SupabaseService } from '../supabase/supabase.service';

export interface SaveBookDto {
  title: string;
  author: string;
  isbn: string;
  subject: BookSubject;
  available: number;
  total: number;
  status: BookStatus;
  cover?: string | null;
}

export interface BookQueryDto {
  search?: string;
  subject?: string;
  status?: string;
  page?: string;
  limit?: string;
}

interface BookRow {
  id: string;
  title: string;
  author: string;
  isbn: string;
  subject: BookSubject;
  available: number;
  total: number;
  status: BookStatus;
  due_note: string | null;
  cover: string | null;
  copy_code: string;
}

const VALID_SUBJECTS: BookSubject[] = [
  'Computer Science',
  'Mathematics',
  'Sciences',
  'Humanities & Economics',
];

const VALID_STATUSES: BookStatus[] = ['Available', 'Low Stock', 'Checked Out'];

export function mapBookRow(row: BookRow): Book {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    isbn: row.isbn,
    subject: row.subject,
    available: row.available,
    total: row.total,
    status: row.status,
    dueNote: row.due_note ?? undefined,
    cover: row.cover ?? undefined,
    copyCode: row.copy_code,
  };
}

@Injectable()
export class BooksService {
  constructor(
    @Inject(SupabaseService) private readonly supabaseService: SupabaseService
  ) {}

  private validateCover(rawCover: unknown): string | null {
    if (rawCover === undefined || rawCover === null) return null;
    if (typeof rawCover !== 'string') {
      throw new BadRequestException('Cover must be a valid image path or HTTPS URL.');
    }
    const trimmed = rawCover.trim();
    if (!trimmed) return null;
    if (trimmed.length > 500) {
      throw new BadRequestException('Cover URL is too long.');
    }
    if (trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        throw new BadRequestException('External cover URLs must use https://.');
      }
      return parsed.toString();
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException('Cover must be a valid https:// URL or preset asset.');
    }
  }

  private validateBookInput(
    payload: Partial<SaveBookDto>
  ): Omit<SaveBookDto, 'cover'> & { cover: string | null } {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    const author = typeof payload.author === 'string' ? payload.author.trim() : '';
    const isbn = typeof payload.isbn === 'string' ? payload.isbn.trim() : '';
    const subject = payload.subject;
    const status = payload.status;
    const total = Number(payload.total);
    const available = Number(payload.available);
    const cover = this.validateCover(payload.cover);

    if (!title || title.length > 200) {
      throw new BadRequestException('Book title must be between 1 and 200 characters.');
    }
    if (!author || author.length > 150) {
      throw new BadRequestException('Author name must be between 1 and 150 characters.');
    }
    if (!isbn || isbn.length > 40) {
      throw new BadRequestException('ISBN must be between 1 and 40 characters.');
    }
    if (!subject || !VALID_SUBJECTS.includes(subject)) {
      throw new BadRequestException('Invalid book subject.');
    }
    if (!status || !VALID_STATUSES.includes(status)) {
      throw new BadRequestException('Invalid availability status.');
    }
    if (!Number.isInteger(total) || total < 1 || total > 1000) {
      throw new BadRequestException('Total copies must be an integer between 1 and 1000.');
    }
    if (!Number.isInteger(available) || available < 0 || available > total) {
      throw new BadRequestException('Available copies must be between 0 and total copies.');
    }

    return { title, author, isbn, subject, available, total, status, cover };
  }

  async findAll(): Promise<Book[]> {
    if (!this.supabaseService.isConfigured) {
      return this.supabaseService.getMemoryStore().books;
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('books')
      .select('id, title, author, isbn, subject, available, total, status, due_note, cover, copy_code')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Supabase books query failed:', error);
      throw new InternalServerErrorException('Failed to load books catalog.');
    }

    return (data as BookRow[]).map(mapBookRow);
  }

  async findPaginated(query: BookQueryDto): Promise<PaginatedResponse<Book>> {
    const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit ?? '24', 10) || 24));
    const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';
    const subject = typeof query.subject === 'string' ? query.subject.trim() : '';
    const status = typeof query.status === 'string' ? query.status.trim() : '';

    const all = await this.findAll();
    const filtered = all.filter((book) => {
      const matchSubj = !subject || subject === 'all' || book.subject === subject;
      const matchStatus = !status || status === 'all' || book.status === status;
      const matchSearch =
        !search ||
        book.title.toLowerCase().includes(search) ||
        book.author.toLowerCase().includes(search) ||
        book.isbn.toLowerCase().includes(search);
      return matchSubj && matchStatus && matchSearch;
    });

    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  async create(payload: Partial<SaveBookDto>): Promise<Book> {
    const clean = this.validateBookInput(payload);
    const codePrefix = clean.title.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'CAT';
    const newBook: Book = {
      id: `bk-${Date.now()}`,
      title: clean.title,
      author: clean.author,
      isbn: clean.isbn,
      subject: clean.subject,
      available: clean.available,
      total: clean.total,
      status: clean.status,
      cover: clean.cover ?? undefined,
      copyCode: `${codePrefix}-01`,
    };

    if (!this.supabaseService.isConfigured) {
      this.supabaseService.getMemoryStore().books.unshift(newBook);
      return newBook;
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('books')
      .insert({
        id: newBook.id,
        title: newBook.title,
        author: newBook.author,
        isbn: newBook.isbn,
        subject: newBook.subject,
        available: newBook.available,
        total: newBook.total,
        status: newBook.status,
        due_note: null,
        cover: clean.cover,
        copy_code: newBook.copyCode,
      })
      .select('id, title, author, isbn, subject, available, total, status, due_note, cover, copy_code')
      .single();

    if (error) {
      console.error('Supabase book insert failed:', error);
      throw new InternalServerErrorException('Failed to add book to catalog.');
    }

    return mapBookRow(data as BookRow);
  }

  async update(id: string, payload: Partial<SaveBookDto>): Promise<Book> {
    if (!id || typeof id !== 'string') {
      throw new BadRequestException('Invalid book ID.');
    }
    const clean = this.validateBookInput(payload);

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      const idx = store.books.findIndex((b) => b.id === id);
      if (idx === -1) {
        throw new NotFoundException('Book not found.');
      }
      store.books[idx] = {
        ...store.books[idx],
        title: clean.title,
        author: clean.author,
        isbn: clean.isbn,
        subject: clean.subject,
        available: clean.available,
        total: clean.total,
        status: clean.status,
        cover: clean.cover !== null ? clean.cover : store.books[idx].cover,
      };
      return store.books[idx];
    }

    const updateFields: Record<string, unknown> = {
      title: clean.title,
      author: clean.author,
      isbn: clean.isbn,
      subject: clean.subject,
      available: clean.available,
      total: clean.total,
      status: clean.status,
    };
    if (payload.cover !== undefined) {
      updateFields.cover = clean.cover;
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('books')
      .update(updateFields)
      .eq('id', id)
      .select('id, title, author, isbn, subject, available, total, status, due_note, cover, copy_code')
      .maybeSingle();

    if (error) {
      console.error('Supabase book update failed:', error);
      throw new InternalServerErrorException('Failed to update book.');
    }
    if (!data) {
      throw new NotFoundException('Book not found.');
    }

    return mapBookRow(data as BookRow);
  }

  async remove(id: string): Promise<{ message: string }> {
    if (!id || typeof id !== 'string') {
      throw new BadRequestException('Invalid book ID.');
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      const book = store.books.find((b) => b.id === id);
      if (!book) {
        throw new NotFoundException('Book not found.');
      }
      if (store.activeLoans.some((l) => l.bookId === id)) {
        throw new ConflictException(
          'Cannot delete a book that currently has active student loans.'
        );
      }
      store.pendingRequests = store.pendingRequests.filter((r) => r.bookId !== id);
      store.waitlistHolds = store.waitlistHolds.filter((w) => w.bookId !== id);
      store.books = store.books.filter((b) => b.id !== id);
      return { message: `Removed "${book.title}" from catalog.` };
    }

    const db = this.supabaseService.getClient();
    const { count: activeCount, error: loanCheckErr } = await db
      .from('active_loans')
      .select('id', { count: 'exact', head: true })
      .eq('book_id', id);

    if (loanCheckErr) {
      console.error('Supabase active loan check before book delete failed:', loanCheckErr);
      throw new InternalServerErrorException('Failed to verify book loan status.');
    }
    if ((activeCount ?? 0) > 0) {
      throw new ConflictException(
        'Cannot delete a book that currently has active student loans.'
      );
    }

    await db.from('pending_requests').delete().eq('book_id', id);
    await db
      .from('waitlist_holds')
      .delete()
      .eq('book_id', id)
      .then(() => undefined, () => undefined);

    const { data: deleted, error: delErr } = await db
      .from('books')
      .delete()
      .eq('id', id)
      .select('title')
      .maybeSingle();

    if (delErr) {
      console.error('Supabase book delete failed:', delErr);
      throw new InternalServerErrorException('Failed to delete book from catalog.');
    }
    if (!deleted) {
      throw new NotFoundException('Book not found.');
    }

    return { message: `Removed "${(deleted as { title: string }).title}" from catalog.` };
  }
}
