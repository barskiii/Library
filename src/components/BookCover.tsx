import { BookOpen } from 'lucide-react';
import { useEffect, useState } from 'react';

interface BookCoverProps {
  src?: string;
  title: string;
  author: string;
  className?: string;
}

export function BookCover({ src, title, author, className = '' }: BookCoverProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col justify-between bg-light-primary-container/60 text-light-on-primary-container p-3 border border-light-outline-variant select-none ${className}`}
      >
        <div className="flex items-center justify-between">
          <BookOpen className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
          <span className="font-mono text-[10px] tracking-wide text-light-on-surface-variant">
            RESERVE
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="font-headline text-xs font-bold leading-snug line-clamp-3 text-light-on-surface">
            {title}
          </span>
          <span className="font-body text-[11px] text-light-on-surface-variant truncate">
            {author}
          </span>
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${title} cover`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
