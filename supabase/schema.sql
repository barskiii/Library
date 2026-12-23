-- Athenaeum University Library & CMS — Supabase PostgreSQL Schema
-- Run this SQL in your Supabase project's SQL Editor.

create table if not exists public.students (
  id text primary key,
  name text not null,
  student_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.app_users (
  id text primary key,
  name text not null,
  email text not null unique,
  password_hash text not null,
  role text not null check (role in ('student', 'librarian', 'admin')),
  student_id text references public.students(id) on delete set null,
  student_code text,
  email_verified boolean not null default false,
  email_verification_code_hash text,
  email_verification_expires_at timestamptz,
  email_verification_attempts integer not null default 0,
  password_reset_code_hash text,
  password_reset_expires_at timestamptz,
  password_reset_attempts integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  created_at timestamptz not null default now()
);

-- Ensure columns & status check constraint exist if app_users was created previously
alter table public.app_users add column if not exists email_verified boolean not null default false;
alter table public.app_users add column if not exists email_verification_code_hash text;
alter table public.app_users add column if not exists email_verification_expires_at timestamptz;
alter table public.app_users add column if not exists email_verification_attempts integer not null default 0;
alter table public.app_users add column if not exists password_reset_code_hash text;
alter table public.app_users add column if not exists password_reset_expires_at timestamptz;
alter table public.app_users add column if not exists password_reset_attempts integer not null default 0;
do $$
begin
  alter table public.app_users drop constraint if exists app_users_status_check;
  alter table public.app_users add constraint app_users_status_check check (status in ('pending', 'approved', 'rejected', 'suspended'));
exception when others then null;
end $$;
update public.app_users
  set email_verified = true
  where id in ('usr-stu-1', 'usr-stu-2', 'usr-stu-3', 'usr-lib-1', 'usr-adm-1', 'usr-pen-1', 'usr-pen-2')
    and email_verified = false;

create table if not exists public.books (
  id text primary key,
  title text not null,
  author text not null,
  isbn text not null,
  subject text not null check (subject in ('Computer Science', 'Mathematics', 'Sciences', 'Humanities & Economics')),
  available integer not null check (available >= 0),
  total integer not null check (total >= 1),
  status text not null check (status in ('Available', 'Low Stock', 'Checked Out')),
  due_note text,
  cover text,
  copy_code text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.pending_requests (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  student_name text not null,
  student_code text not null,
  book_id text not null references public.books(id) on delete cascade,
  book_title text not null,
  isbn text not null,
  request_date text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.active_loans (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  student_name text not null,
  student_code text not null,
  book_id text not null references public.books(id) on delete cascade,
  book_title text not null,
  author text not null,
  isbn text not null,
  borrowed_date text not null,
  due_date text not null,
  overdue_days integer not null default 0,
  renew_count integer not null default 0,
  cover text,
  created_at timestamptz not null default now()
);

alter table public.active_loans add column if not exists renew_count integer not null default 0;

create table if not exists public.waitlist_holds (
  id text primary key,
  student_id text not null references public.students(id) on delete cascade,
  student_name text not null,
  student_code text not null,
  book_id text not null references public.books(id) on delete cascade,
  book_title text not null,
  isbn text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.history_records (
  id text primary key,
  student_id text not null,
  student_name text not null,
  student_code text not null,
  book_id text not null,
  book_title text not null,
  isbn text not null,
  borrowed_date text not null,
  return_date text not null,
  status text not null check (status in ('Returned', 'Overdue', 'Pending', 'Active')),
  created_at timestamptz not null default now()
);

create index if not exists idx_app_users_email on public.app_users(email);
create index if not exists idx_app_users_status on public.app_users(status);
create index if not exists idx_pending_requests_student_id on public.pending_requests(student_id);
create index if not exists idx_active_loans_student_id on public.active_loans(student_id);
create index if not exists idx_active_loans_book_id on public.active_loans(book_id);
create index if not exists idx_waitlist_holds_book_id on public.waitlist_holds(book_id, created_at asc);
create index if not exists idx_waitlist_holds_student_id on public.waitlist_holds(student_id);
create index if not exists idx_history_records_created_at on public.history_records(created_at desc);

-- Grant schema and table privileges to service_role (used by SUPABASE_SECRET_KEY)
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all privileges on all tables in schema public to postgres, service_role;
grant all privileges on all sequences in schema public to postgres, service_role;

-- Enable Row Level Security (NestJS backend accesses tables using SUPABASE_SECRET_KEY / service_role key)
alter table public.students enable row level security;
alter table public.app_users enable row level security;
alter table public.books enable row level security;
alter table public.pending_requests enable row level security;
alter table public.active_loans enable row level security;
alter table public.waitlist_holds enable row level security;
alter table public.history_records enable row level security;

-- Atomic circulation transactions
create or replace function public.approve_rental_request(
  p_request_id text,
  p_loan_id text,
  p_hist_id text,
  p_borrowed_date text,
  p_due_date text,
  p_due_short text
) returns void
language plpgsql
security definer
as $$
declare
  v_req public.pending_requests%rowtype;
  v_book public.books%rowtype;
  v_active_count integer;
  v_next_avail integer;
  v_next_status text;
begin
  select * into v_req from public.pending_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found';
  end if;

  select count(*) into v_active_count from public.active_loans where student_id = v_req.student_id;
  if v_active_count >= 2 then
    raise exception 'Student has reached the 2-book maximum';
  end if;

  select * into v_book from public.books where id = v_req.book_id for update;
  if not found or v_book.available <= 0 then
    raise exception 'No available copies remain';
  end if;

  v_next_avail := greatest(0, v_book.available - 1);
  if v_next_avail <= 0 then
    v_next_status := 'Checked Out';
  elsif v_next_avail = 1 then
    v_next_status := 'Low Stock';
  else
    v_next_status := 'Available';
  end if;

  delete from public.pending_requests where id = p_request_id;

  insert into public.active_loans (
    id, student_id, student_name, student_code, book_id, book_title,
    author, isbn, borrowed_date, due_date, overdue_days, renew_count, cover
  ) values (
    p_loan_id, v_req.student_id, v_req.student_name, v_req.student_code, v_book.id, v_book.title,
    v_book.author, v_book.isbn, p_borrowed_date, p_due_date, 0, 0, v_book.cover
  );

  update public.books
    set available = v_next_avail,
        status = v_next_status,
        due_note = case when v_next_avail = 0 then 'Due ' || p_due_short else null end
    where id = v_book.id;

  insert into public.history_records (
    id, student_id, student_name, student_code, book_id, book_title,
    isbn, borrowed_date, return_date, status
  ) values (
    p_hist_id, v_req.student_id, v_req.student_name, v_req.student_code, v_book.id, v_book.title,
    v_book.isbn, p_borrowed_date, 'Due ' || p_due_date, 'Active'
  );
end;
$$;

create or replace function public.confirm_loan_return(
  p_loan_id text,
  p_hist_id text,
  p_return_date text
) returns void
language plpgsql
security definer
as $$
declare
  v_loan public.active_loans%rowtype;
  v_book public.books%rowtype;
  v_next_avail integer;
  v_next_status text;
begin
  select * into v_loan from public.active_loans where id = p_loan_id for update;
  if not found then
    raise exception 'Loan record not found';
  end if;

  delete from public.active_loans where id = p_loan_id;

  select * into v_book from public.books where id = v_loan.book_id for update;
  if found then
    v_next_avail := least(v_book.total, v_book.available + 1);
    if v_next_avail <= 0 then
      v_next_status := 'Checked Out';
    elsif v_next_avail = 1 then
      v_next_status := 'Low Stock';
    else
      v_next_status := 'Available';
    end if;

    update public.books
      set available = v_next_avail,
          status = v_next_status,
          due_note = null
      where id = v_book.id;
  end if;

  insert into public.history_records (
    id, student_id, student_name, student_code, book_id, book_title,
    isbn, borrowed_date, return_date, status
  ) values (
    p_hist_id, v_loan.student_id, v_loan.student_name, v_loan.student_code, v_loan.book_id, v_loan.book_title,
    v_loan.isbn, v_loan.borrowed_date, p_return_date, 'Returned'
  );
end;
$$;

-- Seed initial students
insert into public.students (id, name, student_code) values
  ('stu-1', 'Maya Lin', 'STU-2026-4109'),
  ('stu-2', 'Jordan Alvarez', 'STU-2026-3842'),
  ('stu-3', 'Priya Nair', 'STU-2026-5014'),
  ('stu-4', 'Devon Patel', 'STU-2026-3318'),
  ('stu-5', 'Ethan Brooks', 'STU-2026-2977'),
  ('stu-6', 'Marcus Vance', 'STU-2026-1823'),
  ('stu-7', 'Hannah Cho', 'STU-2026-4410'),
  ('stu-8', 'Liam O''Connor', 'STU-2026-3915')
on conflict (id) do nothing;

-- Seed initial books
insert into public.books (id, title, author, isbn, subject, available, total, status, due_note, cover, copy_code) values
  ('bk-alg', 'Introduction to Algorithms', 'Thomas H. Cormen', '978-0262046305', 'Computer Science', 4, 5, 'Available', null, '/src/assets/images/cover_algorithms_1796659230855.jpg', 'ALG-02'),
  ('bk-lin', 'Linear Algebra Done Right', 'Sheldon Axler', '978-3031410253', 'Mathematics', 3, 4, 'Available', null, '/src/assets/images/cover_linear_algebra_1796659229889.jpg', 'LIN-01'),
  ('bk-sci', 'The Structure of Scientific Revolutions', 'Thomas S. Kuhn', '978-0226458120', 'Humanities & Economics', 1, 3, 'Low Stock', null, '/src/assets/images/cover_scientific_revolutions_1796659229637.jpg', 'SCI-03'),
  ('bk-bio', 'Molecular Biology of the Cell', 'Bruce Alberts', '978-0393884821', 'Sciences', 5, 5, 'Available', null, '/src/assets/images/cover_molecular_biology_1796659230363.jpg', 'BIO-04'),
  ('bk-eco', 'Principles of Economics', 'N. Gregory Mankiw', '978-0357722718', 'Humanities & Economics', 0, 4, 'Checked Out', 'Due Dec 14', '/src/assets/images/cover_economics_1796659230995.jpg', 'ECO-01'),
  ('bk-psy', 'Thinking, Fast and Slow', 'Daniel Kahneman', '978-0374533557', 'Humanities & Economics', 1, 3, 'Low Stock', null, '/src/assets/images/cover_psychology_1796659231539.jpg', 'PSY-02')
on conflict (id) do nothing;

-- Seed initial active loans
insert into public.active_loans (id, student_id, student_name, student_code, book_id, book_title, author, isbn, borrowed_date, due_date, overdue_days, cover) values
  ('act-1', 'stu-6', 'Marcus Vance', 'STU-2026-1823', 'bk-eco', 'Principles of Economics', 'N. Gregory Mankiw', '978-0357722718', 'Nov 20, 2026', 'Dec 04, 2026', 3, '/src/assets/images/cover_economics_1796659230995.jpg'),
  ('act-2', 'stu-7', 'Hannah Cho', 'STU-2026-4410', 'bk-sci', 'The Structure of Scientific Revolutions', 'Thomas S. Kuhn', '978-0226458120', 'Nov 21, 2026', 'Dec 05, 2026', 2, '/src/assets/images/cover_scientific_revolutions_1796659229637.jpg'),
  ('act-3', 'stu-1', 'Maya Lin', 'STU-2026-4109', 'bk-lin', 'Linear Algebra Done Right', 'Sheldon Axler', '978-3031410253', 'Dec 07, 2026', 'Dec 21, 2026', 0, '/src/assets/images/cover_linear_algebra_1796659229889.jpg'),
  ('act-4', 'stu-4', 'Devon Patel', 'STU-2026-3318', 'bk-alg', 'Introduction to Algorithms', 'Thomas H. Cormen', '978-0262046305', 'Dec 04, 2026', 'Dec 18, 2026', 0, '/src/assets/images/cover_algorithms_1796659230855.jpg'),
  ('act-5', 'stu-2', 'Jordan Alvarez', 'STU-2026-3842', 'bk-eco', 'Principles of Economics', 'N. Gregory Mankiw', '978-0357722718', 'Dec 01, 2026', 'Dec 15, 2026', 0, '/src/assets/images/cover_economics_1796659230995.jpg'),
  ('act-6', 'stu-2', 'Jordan Alvarez', 'STU-2026-3842', 'bk-psy', 'Thinking, Fast and Slow', 'Daniel Kahneman', '978-0374533557', 'Dec 02, 2026', 'Dec 16, 2026', 0, '/src/assets/images/cover_psychology_1796659231539.jpg'),
  ('act-7', 'stu-5', 'Ethan Brooks', 'STU-2026-2977', 'bk-eco', 'Principles of Economics', 'N. Gregory Mankiw', '978-0357722718', 'Dec 02, 2026', 'Dec 16, 2026', 0, '/src/assets/images/cover_economics_1796659230995.jpg'),
  ('act-8', 'stu-5', 'Ethan Brooks', 'STU-2026-2977', 'bk-sci', 'The Structure of Scientific Revolutions', 'Thomas S. Kuhn', '978-0226458120', 'Dec 03, 2026', 'Dec 17, 2026', 0, '/src/assets/images/cover_scientific_revolutions_1796659229637.jpg')
on conflict (id) do nothing;

-- Seed initial pending requests
insert into public.pending_requests (id, student_id, student_name, student_code, book_id, book_title, isbn, request_date) values
  ('req-1', 'stu-8', 'Liam O''Connor', 'STU-2026-3915', 'bk-alg', 'Introduction to Algorithms', '978-0262046305', 'Dec 07, 2026'),
  ('req-2', 'stu-2', 'Jordan Alvarez', 'STU-2026-3842', 'bk-sci', 'The Structure of Scientific Revolutions', '978-0226458120', 'Dec 07, 2026'),
  ('req-3', 'stu-3', 'Priya Nair', 'STU-2026-5014', 'bk-bio', 'Molecular Biology of the Cell', '978-0393884821', 'Dec 06, 2026'),
  ('req-4', 'stu-5', 'Ethan Brooks', 'STU-2026-2977', 'bk-psy', 'Thinking, Fast and Slow', '978-0374533557', 'Dec 06, 2026')
on conflict (id) do nothing;

-- Seed initial history records
insert into public.history_records (id, student_id, student_name, student_code, book_id, book_title, isbn, borrowed_date, return_date, status) values
  ('hist-1', 'stu-9', 'Sophia Chen', 'STU-2026-2104', 'bk-alg', 'Introduction to Algorithms', '978-0262046305', 'Nov 10, 2026', 'Nov 24, 2026', 'Returned'),
  ('hist-2', 'stu-6', 'Marcus Vance', 'STU-2026-1823', 'bk-eco', 'Principles of Economics', '978-0357722718', 'Nov 20, 2026', 'Due Dec 04, 2026', 'Overdue'),
  ('hist-3', 'stu-1', 'Maya Lin', 'STU-2026-4109', 'bk-lin', 'Linear Algebra Done Right', '978-3031410253', 'Dec 07, 2026', 'Due Dec 21, 2026', 'Active'),
  ('hist-4', 'stu-8', 'Liam O''Connor', 'STU-2026-3915', 'bk-bio', 'Molecular Biology of the Cell', '978-0393884821', 'Nov 14, 2026', 'Nov 27, 2026', 'Returned')
on conflict (id) do nothing;
