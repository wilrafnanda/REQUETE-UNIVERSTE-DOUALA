export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Academic Request Management Platform API',
    version: '1.0.0',
    description:
      'REST API for university academic administrative requests, routing, transfers with acceptance, teacher verifications, internal messaging, and notifications.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {},
            },
            required: ['code', 'message'],
          },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/login': {
      post: {
        summary: 'Login with university credentials',
        security: [],
        responses: { '200': { description: 'Access token + user profile' } },
      },
    },
    '/auth/activate-student': {
      post: {
        summary: 'Activate student account using registry matricule',
        security: [],
        responses: { '201': { description: 'Student account activated' } },
      },
    },
    '/auth/refresh': {
      post: {
        summary: 'Refresh access token from HttpOnly refresh cookie',
        security: [],
        responses: { '200': { description: 'New access token' } },
      },
    },
    '/auth/logout': {
      post: {
        summary: 'Clear refresh token cookie',
        responses: { '200': { description: 'Logged out' } },
      },
    },
    '/auth/me': {
      get: {
        summary: 'Get authenticated user profile',
        responses: { '200': { description: 'User profile' } },
      },
    },
    '/auth/change-password': {
      post: {
        summary: 'Change current user password',
        responses: { '200': { description: 'Password updated' } },
      },
    },
    '/requests': {
      get: {
        summary: 'List requests scoped by user role',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'typeCode', in: 'query', schema: { type: 'string' } },
          { name: 'assigneeId', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Paginated requests' } },
      },
      post: {
        summary: 'Submit a new request (students only)',
        responses: { '201': { description: 'Created and auto-routed request' } },
      },
    },
    '/requests/{id}': {
      get: {
        summary: 'Get request detail scoped by role',
        responses: { '200': { description: 'Request detail' } },
      },
    },
    '/requests/{id}/take': {
      post: {
        summary: 'Atomically take charge of a request',
        responses: {
          '200': { description: 'Request taken' },
          '409': { description: 'Already taken or invalid state' },
        },
      },
    },
    '/requests/{id}/respond': {
      post: {
        summary: 'Record processing response (moves to PROCESSED or IN_VALIDATION)',
        responses: { '200': { description: 'Response saved' } },
      },
    },
    '/requests/{id}/validate': {
      post: {
        summary: 'Validate request (Administration only)',
        responses: { '200': { description: 'Request validated' } },
      },
    },
    '/requests/{id}/reject': {
      post: {
        summary: 'Reject request with mandatory reason (if ENABLE_REJECTION)',
        responses: { '200': { description: 'Request rejected' } },
      },
    },
    '/requests/{id}/close': {
      post: {
        summary: 'Close processed request and notify student',
        responses: { '200': { description: 'Request closed' } },
      },
    },
    '/requests/{id}/events': {
      get: {
        summary: 'Get audit event timeline for a request',
        responses: { '200': { description: 'Event list' } },
      },
    },
    '/requests/{id}/attachments': {
      post: {
        summary: 'Upload PDF/JPG/PNG attachment (max 5 MB)',
        responses: { '201': { description: 'Attachment saved' } },
      },
    },
    '/attachments/{id}': {
      get: {
        summary: 'Download attachment (permission-checked)',
        responses: { '200': { description: 'Binary file stream' } },
      },
    },
    '/requests/{id}/transfers': {
      post: {
        summary: 'Initiate transfer to another entity or user',
        responses: { '201': { description: 'Pending transfer created' } },
      },
    },
    '/transfers/{id}/accept': {
      post: {
        summary: 'Accept pending transfer',
        responses: { '200': { description: 'Transfer accepted' } },
      },
    },
    '/transfers/{id}/refuse': {
      post: {
        summary: 'Refuse pending transfer with mandatory reason',
        responses: { '200': { description: 'Transfer refused' } },
      },
    },
    '/transfers/{id}/cancel': {
      post: {
        summary: 'Cancel pending transfer by sender',
        responses: { '200': { description: 'Transfer cancelled' } },
      },
    },
    '/requests/{id}/comments': {
      get: { summary: 'List internal thread comments (non-students)' },
      post: { summary: 'Post internal comment (non-students)' },
    },
    '/requests/{id}/student-messages': {
      get: { summary: 'List student complement messages' },
      post: { summary: 'Send complement request or student reply' },
    },
    '/requests/{id}/verifications': {
      post: { summary: 'Send verification request to a department teacher' },
    },
    '/verifications': {
      get: { summary: 'List verification requests for teacher or department' },
    },
    '/verifications/{id}/answer': {
      post: { summary: 'Teacher submits verification outcome and justification' },
    },
    '/conversations': {
      get: { summary: 'List internal conversations' },
      post: { summary: 'Create internal conversation' },
    },
    '/conversations/{id}/messages': {
      get: { summary: 'Get conversation messages' },
      post: { summary: 'Send message in internal conversation' },
    },
    '/conversations/{id}/read': {
      post: { summary: 'Mark conversation as read' },
    },
    '/users/directory': {
      get: { summary: 'List active non-student internal directory' },
    },
    '/entities/{id}/subcontractors': {
      get: { summary: 'List entity staff' },
      post: { summary: 'Create subcontractor account (entity admin only)' },
    },
    '/departments/{id}/teachers': {
      post: { summary: 'Create teacher account (department admin only)' },
    },
    '/users/{id}': {
      patch: { summary: 'Activate/deactivate account or reset password' },
    },
    '/request-types/{id}': {
      patch: { summary: 'Update routing or validation requirement (Administration admin)' },
    },
    '/student-registry/import': {
      post: { summary: 'Import or preview CSV student registry (IT Unit admin)' },
    },
    '/settings': {
      get: { summary: 'Get platform feature flags' },
      patch: { summary: 'Update platform feature flags (Administration admin)' },
    },
    '/stats/overview': {
      get: { summary: 'Get entity-scoped statistics overview' },
    },
    '/notifications': {
      get: { summary: 'List paginated notifications with unread count' },
    },
    '/notifications/{id}/read': {
      post: { summary: 'Mark notification as read' },
    },
    '/notifications/read-all': {
      post: { summary: 'Mark all notifications as read' },
    },
  },
};
