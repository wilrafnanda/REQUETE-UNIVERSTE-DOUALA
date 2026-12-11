import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send } from 'lucide-react';
import { api, ApiClientError } from '../api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { useToast } from '../components/ToastContext.tsx';
import { USER_KIND_LABELS, formatDateTimeFr } from '../labels.ts';

export function MessagingPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newBody, setNewBody] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [dirSearch, setDirSearch] = useState('');

  const convsQuery = useQuery({
    queryKey: ['conversations'],
    queryFn: () => api.listConversations(),
  });

  const detailQuery = useQuery({
    queryKey: ['conversation', selectedId],
    queryFn: () => api.getConversationMessages(selectedId!),
    enabled: Boolean(selectedId),
  });

  const directoryQuery = useQuery({
    queryKey: ['directory'],
    queryFn: () => api.getDirectory(),
  });

  const sendMut = useMutation({
    mutationFn: () => api.sendConversationMessage(selectedId!, replyText),
    onSuccess: () => {
      setReplyText('');
      queryClient.invalidateQueries({ queryKey: ['conversation', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.createConversation({
        subject: newSubject,
        participantIds: selectedUsers,
        initialMessage: newBody,
      }),
    onSuccess: (res) => {
      notify('Conversation créée.', 'success');
      setShowNewModal(false);
      setNewSubject('');
      setNewBody('');
      setSelectedUsers([]);
      setSelectedId(res.conversation.id);
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (err) =>
      notify(err instanceof ApiClientError ? err.message : 'Erreur', 'error'),
  });

  const conversations = convsQuery.data?.conversations ?? [];
  const activeConv = detailQuery.data?.conversation;
  const directory = (directoryQuery.data?.users ?? []).filter(
    (u) =>
      u.id !== user?.id &&
      (u.displayName.toLowerCase().includes(dirSearch.toLowerCase()) ||
        (u.entityName ?? '').toLowerCase().includes(dirSearch.toLowerCase())),
  );

  function toggleRecipient(uid: string) {
    setSelectedUsers((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  }

  return (
    <AppShell title="Messagerie interne">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-h-[540px]">
        {/* Conversations List */}
        <section className="rounded-lg border border-slate-200 bg-white flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Conversations
            </h2>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nouveau</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
            {conversations.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">
                Aucune conversation interne pour le moment.
              </p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-4 hover:bg-slate-50 transition-colors ${
                    selectedId === c.id ? 'bg-indigo-50/60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {c.subject}
                    </p>
                    {c.unreadCount > 0 && (
                      <span className="font-mono text-xs font-semibold text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded tabular-nums">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 truncate">
                    {c.participants.map((p) => p.displayName).join(', ')}
                  </p>
                  {c.lastMessage && (
                    <p className="mt-1 text-xs text-slate-600 truncate">
                      {c.lastMessage.body}
                    </p>
                  )}
                </button>
              ))
            )}
          </div>
        </section>

        {/* Thread View */}
        <section className="lg:col-span-2 rounded-lg border border-slate-200 bg-white flex flex-col overflow-hidden">
          {!selectedId || !activeConv ? (
            <div className="flex-1 flex items-center justify-center p-10 text-sm text-slate-500">
              Sélectionnez une conversation ou créez-en une nouvelle avec l’annuaire interne.
            </div>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    {activeConv.subject}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Participants :{' '}
                    {activeConv.participants.map((p) => p.displayName).join(', ')}
                  </p>
                </div>
                {activeConv.requestId && (
                  <Link
                    to={`/requetes/${activeConv.requestId}`}
                    className="font-mono text-xs font-medium text-indigo-700 hover:underline shrink-0"
                  >
                    {activeConv.requestReference}
                  </Link>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[420px]">
                {activeConv.messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-md border p-3.5 text-sm ${
                        mine
                          ? 'border-indigo-200 bg-indigo-50 ml-8'
                          : 'border-slate-200 bg-slate-50 mr-8'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                        <span className="font-medium text-slate-800">
                          {m.senderName}
                        </span>
                        <span className="tabular-nums">
                          {formatDateTimeFr(m.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-900 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!replyText.trim()) return;
                  sendMut.mutate();
                }}
                className="border-t border-slate-200 p-4 flex gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Écrire un message..."
                  aria-label="Message"
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendMut.isPending}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Envoyer</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {/* New Conversation Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Nouvelle conversation interne
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Sujet
                </label>
                <input
                  type="text"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Objet de la discussion"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Destinataires (annuaire interne)
                </label>
                <input
                  type="search"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="Filtrer par nom ou service..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                />
                <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-100">
                  {directory.map((u) => (
                    <label
                      key={u.id}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedUsers.includes(u.id)}
                        onChange={() => toggleRecipient(u.id)}
                      />
                      <span className="font-medium text-slate-900">
                        {u.displayName}
                      </span>
                      <span className="text-slate-500">
                        · {u.entityName} ({USER_KIND_LABELS[u.kind]})
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Message initial
                </label>
                <textarea
                  rows={3}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={
                  createMut.isPending ||
                  newSubject.trim().length < 2 ||
                  selectedUsers.length === 0 ||
                  !newBody.trim()
                }
                onClick={() => createMut.mutate()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Démarrer
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
