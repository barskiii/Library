import { Module } from '@nestjs/common';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { BooksController } from './books/books.controller';
import { BooksService } from './books/books.service';
import { CirculationController } from './circulation/circulation.controller';
import { CirculationService } from './circulation/circulation.service';
import { SupabaseService } from './supabase/supabase.service';

@Module({
  controllers: [AuthController, BooksController, CirculationController],
  providers: [
    SupabaseService,
    AuthService,
    AuthGuard,
    BooksService,
    CirculationService,
  ],
})
export class AppModule {}
