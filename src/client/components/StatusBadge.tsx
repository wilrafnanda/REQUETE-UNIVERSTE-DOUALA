import {
  CheckCircle2,
  Clock,
  ArrowRightLeft,
  ShieldCheck,
  XCircle,
  MessageSquareMore,
  Send,
  FolderCheck,
} from 'lucide-react';
import { STATUS_LABELS } from '../labels.ts';
import type { RequestStatus } from '../types.ts';

export function StatusBadge({ status }: { status: RequestStatus }) {
  const config: Record<
    RequestStatus,
    { text: string; border: string; bg: string; Icon: typeof Clock }
  > = {
    SUBMITTED: {
      text: 'text-slate-700',
      border: 'border-slate-200',
      bg: 'bg-slate-50',
      Icon: Send,
    },
    ROUTED: {
      text: 'text-sky-800',
      border: 'border-sky-200',
      bg: 'bg-sky-50',
      Icon: Send,
    },
    IN_PROGRESS: {
      text: 'text-indigo-800',
      border: 'border-indigo-200',
      bg: 'bg-indigo-50',
      Icon: Clock,
    },
    PENDING_TRANSFER: {
      text: 'text-amber-800',
      border: 'border-amber-200',
      bg: 'bg-amber-50',
      Icon: ArrowRightLeft,
    },
    IN_VALIDATION: {
      text: 'text-violet-800',
      border: 'border-violet-200',
      bg: 'bg-violet-50',
      Icon: ShieldCheck,
    },
    WAITING_STUDENT: {
      text: 'text-amber-800',
      border: 'border-amber-200',
      bg: 'bg-amber-50',
      Icon: MessageSquareMore,
    },
    PROCESSED: {
      text: 'text-emerald-800',
      border: 'border-emerald-200',
      bg: 'bg-emerald-50',
      Icon: CheckCircle2,
    },
    CLOSED: {
      text: 'text-slate-700',
      border: 'border-slate-300',
      bg: 'bg-slate-100',
      Icon: FolderCheck,
    },
    REJECTED: {
      text: 'text-rose-800',
      border: 'border-rose-200',
      bg: 'bg-rose-50',
      Icon: XCircle,
    },
  };

  const c = config[status] ?? config.SUBMITTED;
  const Icon = c.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${c.bg} ${c.border} ${c.text}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{STATUS_LABELS[status] ?? status}</span>
    </span>
  );
}
