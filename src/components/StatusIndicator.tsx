import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

type StatusTone = 'success' | 'warning' | 'error';

interface StatusIndicatorProps {
  label: string;
  tone: StatusTone;
}

export function StatusIndicator({ label, tone }: StatusIndicatorProps) {
  const styles: Record<StatusTone, string> = {
    success: 'bg-success-container text-on-success-container',
    warning: 'bg-warning-container text-on-warning-container',
    error: 'bg-light-error-container text-light-on-error-container',
  };

  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'warning' ? Clock : AlertTriangle;

  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-label font-semibold whitespace-nowrap shrink-0 ${styles[tone]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function getToneForBookStatus(status: string): StatusTone {
  if (status === 'Available' || status === 'Returned') return 'success';
  if (status === 'Low Stock' || status === 'Pending' || status === 'Active') return 'warning';
  return 'error';
}
