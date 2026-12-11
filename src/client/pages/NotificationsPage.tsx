import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Check } from 'lucide-react';
import { api } from '../api.ts';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { formatDateTimeFr } from '../labels.ts';

export function NotificationsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['notifications-list'],
    queryFn: () => api.listNotifications(1, 50),
  });

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
    queryClient.invalidateQueries({ queryKey: ['notifications-badge'] });
  }

  const markReadMut = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: refresh,
  });

  const markAllMut = useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: () => {
      notify('Toutes les notifications ont été marquées comme lues.', 'success');
      refresh();
    },
  });

  const items = query.data?.items ?? [];
  const unreadCount = query.data?.unreadCount ?? 0;

  return (
    <AppShell title="Notifications">
      <div className="max-w-3xl space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-600 tabular-nums">
            {unreadCount} notification(s) non lue(s)
          </p>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllMut.mutate()}
              disabled={markAllMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Tout marquer comme lu</span>
            </button>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
          {query.isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Aucune notification reçue pour le moment.
            </div>
          ) : (
            items.map((n) => {
              const targetLink = n.requestId
                ? `/requetes/${n.requestId}`
                : n.conversationId
                  ? '/messagerie'
                  : null;
              return (
                <div
                  key={n.id}
                  className={`p-4 flex items-start justify-between gap-4 ${
                    n.readAt ? 'bg-white' : 'bg-indigo-50/40'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900 text-sm">
                        {n.title}
                      </span>
                      {!n.readAt && (
                        <span className="text-indigo-700 font-medium">· Non lue</span>
                      )}
                    </div>
                    <p className="text-sm text-slate-700">{n.body}</p>
                    <div className="flex items-center gap-3 text-xs text-slate-500 pt-1">
                      <span className="tabular-nums">
                        {formatDateTimeFr(n.createdAt)}
                      </span>
                      {targetLink && (
                        <Link
                          to={targetLink}
                          onClick={() => {
                            if (!n.readAt) markReadMut.mutate(n.id);
                          }}
                          className="font-medium text-indigo-700 hover:underline"
                        >
                          Ouvrir le dossier
                        </Link>
                      )}
                    </div>
                  </div>
                  {!n.readAt && (
                    <button
                      type="button"
                      onClick={() => markReadMut.mutate(n.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 shrink-0"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Lu</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </AppShell>
  );
}
