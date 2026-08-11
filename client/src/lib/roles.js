/**
 * Display metadata only. The authoritative grants come from the server on
 * /auth/me — this file never decides what anyone is allowed to do, it only
 * decides how to draw it.
 */
export const ROLE_META = {
  ADMIN: {
    label: 'Admin',
    code: 'ADM',
    color: 'var(--gate-admin)',
    summary: 'Manages the workforce: roles, account status, and the audit trail.',
  },
  EDITOR: {
    label: 'Editor',
    code: 'EDT',
    color: 'var(--gate-editor)',
    summary: 'Writes and manages their own documents. No access to user management.',
  },
  VIEWER: {
    label: 'Viewer',
    code: 'VWR',
    color: 'var(--gate-viewer)',
    summary: 'Reads only their own records. The role every new account starts at.',
  },
};

export const STATUS_META = {
  ACTIVE: { label: 'Active', tone: 'ok' },
  INACTIVE: { label: 'Inactive', tone: 'danger' },
};

export const PERMISSION_LABELS = {
  'profile:read:self': 'View own profile',
  'profile:update:self': 'Edit own profile',
  'document:create': 'Create documents',
  'document:read:own': 'Read own documents',
  'document:read:any': 'Read all documents',
  'document:update:own': 'Edit own documents',
  'document:update:any': 'Edit any document',
  'document:delete:own': 'Delete own documents',
  'document:delete:any': 'Delete any document',
  'user:read:any': 'View the user directory',
  'user:update:role': 'Change roles',
  'user:update:status': 'Activate / deactivate accounts',
  'user:delete': 'Delete accounts',
  'audit:read': 'Read the audit trail',
};

export const holds = (user, permission) => Boolean(user?.permissions?.includes(permission));

export const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';

export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
      })
    : '—';
