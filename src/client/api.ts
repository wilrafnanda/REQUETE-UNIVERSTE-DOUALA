import type {
  AppSettings,
  ConversationDetail,
  ConversationSummary,
  DirectoryUser,
  EntityItem,
  NotificationItem,
  RequestDetail,
  RequestSummary,
  RequestTypeItem,
  StatsOverview,
  TransferItem,
  UserProfile,
  VerificationItem,
} from './types.ts';

// Keep access token strictly in JS memory (never in localStorage/sessionStorage)
let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (
    options.body &&
    typeof options.body === 'string' &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && !options.skipAuthRefresh && path !== '/auth/refresh') {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      headers.set('Authorization', `Bearer ${accessToken}`);
      const retry = await fetch(`/api/v1${path}`, {
        ...options,
        headers,
        credentials: 'include',
      });
      return handleResponse<T>(retry);
    }
  }

  return handleResponse<T>(res);
}

async function handleResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const json = await res.json();
      const errObj = json?.error;
      throw new ApiClientError(
        res.status,
        errObj?.code ?? 'API_ERROR',
        errObj?.message ?? 'Une erreur est survenue.',
        errObj?.details,
      );
    }
    throw new ApiClientError(res.status, 'HTTP_ERROR', `Erreur HTTP ${res.status}`);
  }
  if (contentType.includes('application/json')) {
    return res.json() as Promise<T>;
  }
  return undefined as T;
}

export async function tryRefreshToken(): Promise<{
  accessToken: string;
  user: UserProfile;
} | null> {
  try {
    const res = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!res.ok) {
      setAccessToken(null);
      return null;
    }
    const data = (await res.json()) as { accessToken: string; user: UserProfile };
    setAccessToken(data.accessToken);
    return data;
  } catch {
    setAccessToken(null);
    return null;
  }
}

export const api = {
  // Auth
  login: async (login: string, password: string) => {
    const data = await apiRequest<{ accessToken: string; user: UserProfile }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ login, password }),
        skipAuthRefresh: true,
      },
    );
    setAccessToken(data.accessToken);
    return data;
  },

  loginWithFirebase: async (idToken: string) => {
    const data = await apiRequest<{ accessToken: string; user: UserProfile }>(
      '/auth/firebase',
      {
        method: 'POST',
        body: JSON.stringify({ idToken }),
        skipAuthRefresh: true,
      },
    );
    setAccessToken(data.accessToken);
    return data;
  },

  activateStudent: async (payload: {
    matricule: string;
    birthDate?: string;
    password: string;
  }) => {
    const data = await apiRequest<{ accessToken: string; user: UserProfile }>(
      '/auth/activate-student',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        skipAuthRefresh: true,
      },
    );
    setAccessToken(data.accessToken);
    return data;
  },

  logout: async () => {
    await apiRequest('/auth/logout', { method: 'POST', skipAuthRefresh: true });
    setAccessToken(null);
  },

  me: () => apiRequest<{ user: UserProfile }>('/auth/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ ok: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Reference
  getEntities: () => apiRequest<{ entities: EntityItem[] }>('/entities'),
  getRequestTypes: () =>
    apiRequest<{ requestTypes: RequestTypeItem[] }>('/request-types'),
  getSettings: () => apiRequest<{ settings: AppSettings }>('/settings'),
  updateSettings: (updates: Partial<AppSettings>) =>
    apiRequest<{ settings: AppSettings }>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),
  updateRequestType: (
    id: string,
    payload: {
      requiresValidation?: boolean;
      targetKind?: 'DEPARTMENT_OF_STUDENT' | 'ENTITY';
      targetEntityId?: string | null;
      isActive?: boolean;
    },
  ) =>
    apiRequest<{ requestType: RequestTypeItem }>(`/request-types/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Stats
  getStatsOverview: () =>
    apiRequest<{ stats: StatsOverview }>('/stats/overview'),

  // Requests
  listRequests: (params: Record<string, string | number | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    }
    return apiRequest<{
      items: RequestSummary[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/requests?${sp.toString()}`);
  },

  getRequest: (id: string) =>
    apiRequest<{ request: RequestDetail }>(`/requests/${id}`),

  createRequest: (payload: {
    typeId: string;
    subject: string;
    description: string;
    details: Record<string, unknown>;
  }) =>
    apiRequest<{ request: RequestDetail }>('/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  takeRequest: (id: string) =>
    apiRequest<{ request: RequestSummary }>(`/requests/${id}/take`, {
      method: 'POST',
    }),

  respondRequest: (id: string, responseText: string) =>
    apiRequest<{ request: RequestSummary }>(`/requests/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ responseText }),
    }),

  validateRequest: (id: string, comment?: string) =>
    apiRequest<{ request: RequestSummary }>(`/requests/${id}/validate`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }),

  rejectRequest: (id: string, reason: string) =>
    apiRequest<{ request: RequestSummary }>(`/requests/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  closeRequest: (id: string, responseText?: string) =>
    apiRequest<{ request: RequestSummary }>(`/requests/${id}/close`, {
      method: 'POST',
      body: JSON.stringify({ responseText }),
    }),

  addInternalComment: (id: string, body: string) =>
    apiRequest(`/requests/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  postStudentMessage: (id: string, body: string) =>
    apiRequest(`/requests/${id}/student-messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  uploadAttachment: async (
    requestId: string,
    file: File,
    visibility: 'STUDENT' | 'INTERNAL' = 'STUDENT',
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('visibility', visibility);
    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    headers.set('X-Requested-With', 'XMLHttpRequest');
    const res = await fetch(`/api/v1/requests/${requestId}/attachments`, {
      method: 'POST',
      body: form,
      headers,
      credentials: 'include',
    });
    return handleResponse<{ attachment: { id: string } }>(res);
  },

  downloadAttachment: async (attachmentId: string, filename: string) => {
    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    const res = await fetch(`/api/v1/attachments/${attachmentId}`, {
      headers,
      credentials: 'include',
    });
    if (!res.ok) {
      throw new ApiClientError(
        res.status,
        'DOWNLOAD_ERROR',
        'Impossible de télécharger cette pièce jointe.',
      );
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Transfers
  listTransfers: () => apiRequest<{ transfers: TransferItem[] }>('/transfers'),
  createTransfer: (
    requestId: string,
    payload: { toEntityId: string; toUserId?: string | null; reason: string },
  ) =>
    apiRequest(`/requests/${requestId}/transfers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  acceptTransfer: (transferId: string) =>
    apiRequest(`/transfers/${transferId}/accept`, { method: 'POST' }),
  refuseTransfer: (transferId: string, reason: string) =>
    apiRequest(`/transfers/${transferId}/refuse`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  cancelTransfer: (transferId: string) =>
    apiRequest(`/transfers/${transferId}/cancel`, { method: 'POST' }),

  // Verifications
  listVerifications: () =>
    apiRequest<{ verifications: VerificationItem[] }>('/verifications'),
  createVerification: (
    requestId: string,
    payload: { teacherId: string; question: string; dueDate: string },
  ) =>
    apiRequest(`/requests/${requestId}/verifications`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  answerVerification: (
    verificationId: string,
    payload: {
      outcome: 'CONFIRMED' | 'TO_CORRECT';
      proposedMark?: number | null;
      justification: string;
    },
  ) =>
    apiRequest(`/verifications/${verificationId}/answer`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Messaging
  getDirectory: () => apiRequest<{ users: DirectoryUser[] }>('/users/directory'),
  listConversations: () =>
    apiRequest<{ conversations: ConversationSummary[] }>('/conversations'),
  createConversation: (payload: {
    subject: string;
    participantIds: string[];
    initialMessage: string;
    requestId?: string | null;
  }) =>
    apiRequest<{ conversation: { id: string } }>('/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getConversationMessages: (id: string) =>
    apiRequest<{ conversation: ConversationDetail }>(
      `/conversations/${id}/messages`,
    ),
  sendConversationMessage: (id: string, body: string) =>
    apiRequest(`/conversations/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  // Accounts & Registry
  listEntityStaff: (entityId: string) =>
    apiRequest<{
      users: Array<{
        id: string;
        login: string;
        displayName: string;
        kind: string;
        jobTitle: string | null;
        isActive: boolean;
        lastLoginAt: string | null;
      }>;
    }>(`/entities/${entityId}/subcontractors`),
  createSubcontractor: (
    entityId: string,
    payload: { login: string; displayName: string; password: string; jobTitle?: string },
  ) =>
    apiRequest(`/entities/${entityId}/subcontractors`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createTeacher: (
    deptId: string,
    payload: { login: string; displayName: string; password: string },
  ) =>
    apiRequest(`/departments/${deptId}/teachers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUserAccount: (
    userId: string,
    payload: { isActive?: boolean; resetPassword?: string },
  ) =>
    apiRequest(`/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  listStudentRegistry: () =>
    apiRequest<{
      students: Array<{
        id: string;
        matricule: string;
        lastName: string;
        firstName: string;
        birthDate: string | null;
        academicYear: string;
        isActivated: boolean;
        departmentName: string;
        departmentCode: string;
        programName: string;
        programCode: string;
      }>;
    }>('/student-registry'),
  importStudentRegistry: (csv: string, dryRun: boolean) =>
    apiRequest<{
      report: {
        dryRun: boolean;
        totalRows: number;
        validCount: number;
        importedCount: number;
        errorCount: number;
        preview: Array<{
          matricule: string;
          lastName: string;
          firstName: string;
          academicYear: string;
        }>;
        errors: Array<{ line: number; matricule?: string; reason: string }>;
      };
    }>('/student-registry/import', {
      method: 'POST',
      body: JSON.stringify({ csv, dryRun }),
    }),

  // Notifications
  listNotifications: (page = 1, pageSize = 20) =>
    apiRequest<{
      items: NotificationItem[];
      total: number;
      unreadCount: number;
    }>(`/notifications?page=${page}&pageSize=${pageSize}`),
  markNotificationRead: (id: string) =>
    apiRequest(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    apiRequest('/notifications/read-all', { method: 'POST' }),
};
