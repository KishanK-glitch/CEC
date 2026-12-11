import {
  REQUEST_ROLES,
  REVIEWER_ROLES,
  ROLE_LABELS as HIERARCHY_ROLE_LABELS,
  getNextAuthority,
  isHigherAuthority,
  getAvailableDecisions,
} from '../utils/approvalHierarchy';

export const ROLES = Object.freeze({
  STUDENT: 'Student',
  TG: 'TG',
  CA: 'CA',
  HOD: 'HOD',
  DEAN: 'Dean',
  PRINCIPAL: 'Principal',
  ADMIN: 'Admin',
});

export const FACULTY_ROLES = Object.freeze([
  ROLES.TG,
  ROLES.CA,
  ROLES.HOD,
  ROLES.DEAN,
  ROLES.PRINCIPAL,
]);

export const ROLE_LABELS = Object.freeze({
  ...HIERARCHY_ROLE_LABELS,
});

export const PERMISSIONS = Object.freeze({
  VIEW_DASHBOARD: 'view_dashboard',

  SUBMIT_REQUEST: 'submit_request',
  TRACK_REQUEST: 'track_request',

  VIEW_GRAPH: 'view_graph',

  REVIEW_APPROVAL: 'review_approval',
  APPROVE_REQUEST: 'approve_request',
  FORWARD_REQUEST: 'forward_request',
  REJECT_REQUEST: 'reject_request',

  VIEW_ACTIVITY: 'view_activity',
  VIEW_AUDIT: 'view_audit',

  VIEW_ATTACHMENTS: 'view_attachments',
  UPLOAD_ATTACHMENTS: 'upload_attachments',

  VIEW_NOTIFICATIONS: 'view_notifications',

  MANAGE_USERS: 'manage_users',
  MANAGE_POLICIES: 'manage_policies',
  MANAGE_RESOURCES: 'manage_resources',

  RESET_DEMO: 'reset_demo',
});

const commonPermissions = [
  PERMISSIONS.VIEW_DASHBOARD,
  PERMISSIONS.VIEW_ACTIVITY,
  PERMISSIONS.VIEW_NOTIFICATIONS,
];

const requesterPermissions = [
  PERMISSIONS.SUBMIT_REQUEST,
  PERMISSIONS.TRACK_REQUEST,
  PERMISSIONS.UPLOAD_ATTACHMENTS,
  PERMISSIONS.VIEW_ATTACHMENTS,
];

const reviewerPermissions = [
  PERMISSIONS.REVIEW_APPROVAL,
  PERMISSIONS.APPROVE_REQUEST,
  PERMISSIONS.REJECT_REQUEST,
  PERMISSIONS.VIEW_ATTACHMENTS,
];

const facultyPermissions = [
  ...commonPermissions,
  ...reviewerPermissions,
  PERMISSIONS.VIEW_GRAPH,
  PERMISSIONS.VIEW_AUDIT,
];

const facultyRequesterPermissions = [
  ...new Set([
    ...facultyPermissions,
    ...requesterPermissions,
    PERMISSIONS.FORWARD_REQUEST,
  ]),
];

const ROLE_PERMISSIONS = Object.freeze({
  Student: Object.freeze([
    ...commonPermissions,
    ...requesterPermissions,
  ]),

  TG: Object.freeze([
    ...facultyRequesterPermissions,
  ]),

  CA: Object.freeze([
    ...facultyRequesterPermissions,
  ]),

  HOD: Object.freeze([
    ...facultyRequesterPermissions,
  ]),

  Dean: Object.freeze([
    ...facultyRequesterPermissions,
  ]),

  Principal: Object.freeze([
    ...facultyPermissions,
  ]),

  Admin: Object.freeze([
    ...commonPermissions,

    PERMISSIONS.VIEW_GRAPH,
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.VIEW_ATTACHMENTS,

    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.MANAGE_POLICIES,
    PERMISSIONS.MANAGE_RESOURCES,

    PERMISSIONS.RESET_DEMO,
  ]),
});

export function isValidRole(role) {
  return Object.values(ROLES).includes(role);
}

export function isFacultyRole(role) {
  return FACULTY_ROLES.includes(role);
}

export function hasPermission(
  role,
  permission
) {
  if (!isValidRole(role)) {
    return false;
  }

  return (
    ROLE_PERMISSIONS[role]?.includes(
      permission
    ) || false
  );
}

export function getRolePermissions(role) {
  if (!isValidRole(role)) {
    return [];
  }

  return [...ROLE_PERMISSIONS[role]];
}

export function getRoleLabel(role) {
  if (!isValidRole(role)) {
    return 'Unknown role';
  }

  return ROLE_LABELS[role] || role;
}

export function canSubmitRequest(role) {
  return (
    REQUEST_ROLES.includes(role) &&
    hasPermission(
      role,
      PERMISSIONS.SUBMIT_REQUEST
    )
  );
}

export function canTrackRequests(role) {
  return hasPermission(
    role,
    PERMISSIONS.TRACK_REQUEST
  );
}

export function canUploadAttachments(role) {
  return (
    canSubmitRequest(role) &&
    hasPermission(
      role,
      PERMISSIONS.UPLOAD_ATTACHMENTS
    )
  );
}

export function canViewAudit(role) {
  return hasPermission(
    role,
    PERMISSIONS.VIEW_AUDIT
  );
}

export function canReviewRequests(role) {
  return (
    REVIEWER_ROLES.includes(role) &&
    hasPermission(
      role,
      PERMISSIONS.REVIEW_APPROVAL
    )
  );
}

export function isOwnRequest(
  userId,
  approval
) {
  if (
    !userId ||
    !approval?.requesterId
  ) {
    return false;
  }

  return (
    userId === approval.requesterId
  );
}

export function canReviewApproval(
  role,
  approval,
  reviewerId = null
) {
  if (!canReviewRequests(role)) {
    return false;
  }

  if (!approval) {
    return false;
  }

  if (approval.status !== 'pending') {
    return false;
  }

  if (approval.requiredRole !== role) {
    return false;
  }

  if (
    !reviewerId ||
    !approval.requesterId ||
    !approval.requesterRole
  ) {
    return false;
  }

  if (
    isOwnRequest(
      reviewerId,
      approval
    )
  ) {
    return false;
  }

  if (
    !isHigherAuthority(
      role,
      approval.requesterRole
    )
  ) {
    return false;
  }

  return true;
}

export function getApprovalPermissions(
  role,
  approval,
  reviewerId
) {
  const unavailable = {
    approve: false,
    forward: false,
    reject: false,
    nextAuthority: null,
  };

  if (
    !canReviewApproval(
      role,
      approval,
      reviewerId
    )
  ) {
    return unavailable;
  }

  const available = getAvailableDecisions(
    approval,
    role,
    reviewerId
  );

  const approve =
    available.approve &&
    hasPermission(
      role,
      PERMISSIONS.APPROVE_REQUEST
    );

  const forward =
    available.forward &&
    hasPermission(
      role,
      PERMISSIONS.FORWARD_REQUEST
    );

  const reject =
    available.reject &&
    hasPermission(
      role,
      PERMISSIONS.REJECT_REQUEST
    );

  return {
    approve,
    forward,
    reject,

    nextAuthority: forward
      ? available.nextAuthority
      : null,
  };
}

export function canApproveRequest(
  role,
  approval,
  reviewerId
) {
  return getApprovalPermissions(
    role,
    approval,
    reviewerId
  ).approve;
}

export function canForwardRequest(
  role,
  approval,
  reviewerId
) {
  return getApprovalPermissions(
    role,
    approval,
    reviewerId
  ).forward;
}

export function canRejectRequest(
  role,
  approval,
  reviewerId
) {
  return getApprovalPermissions(
    role,
    approval,
    reviewerId
  ).reject;
}

export function getForwardAuthority(
  role,
  approval,
  reviewerId
) {
  if (
    !canForwardRequest(
      role,
      approval,
      reviewerId
    )
  ) {
    return null;
  }

  return getNextAuthority(role);
}

export function canViewRequest(
  role,
  approval,
  userId
) {
  if (
    !isValidRole(role) ||
    !approval ||
    !userId
  ) {
    return false;
  }

  if (role === ROLES.ADMIN) {
    return true;
  }

  if (
    isOwnRequest(
      userId,
      approval
    )
  ) {
    return true;
  }

  if (!isFacultyRole(role)) {
    return false;
  }

  if (approval.requiredRole === role) {
    return true;
  }

  const history = Array.isArray(
    approval.approvalHistory
  )
    ? approval.approvalHistory
    : [];

  return history.some(
    (record) =>
      record.reviewerId === userId
  );
}

export function canViewAttachments(
  role,
  approval,
  userId
) {
  return (
    hasPermission(
      role,
      PERMISSIONS.VIEW_ATTACHMENTS
    ) &&
    canViewRequest(
      role,
      approval,
      userId
    )
  );
}

export function filterVisibleApprovals(
  approvals = [],
  role,
  userId
) {
  if (!Array.isArray(approvals)) {
    return [];
  }

  return approvals.filter(
    (approval) =>
      canViewRequest(
        role,
        approval,
        userId
      )
  );
}

export function filterPendingApprovals(
  approvals = [],
  role,
  reviewerId
) {
  if (!Array.isArray(approvals)) {
    return [];
  }

  return approvals.filter(
    (approval) =>
      canReviewApproval(
        role,
        approval,
        reviewerId
      )
  );
}

export function filterOwnRequests(
  approvals = [],
  userId
) {
  if (
    !Array.isArray(approvals) ||
    !userId
  ) {
    return [];
  }

  return approvals.filter(
    (approval) =>
      isOwnRequest(
        userId,
        approval
      )
  );
}

export function getPendingApprovalCount(
  approvals = [],
  role,
  reviewerId
) {
  return filterPendingApprovals(
    approvals,
    role,
    reviewerId
  ).length;
}

export function canResetDemo(role) {
  return hasPermission(
    role,
    PERMISSIONS.RESET_DEMO
  );
}

export function canAccessPage(role, page) {
  const pagePermissions = {
    overview:
      PERMISSIONS.VIEW_DASHBOARD,

    request:
      PERMISSIONS.SUBMIT_REQUEST,

    'my-requests':
      PERMISSIONS.TRACK_REQUEST,

    myRequests:
      PERMISSIONS.TRACK_REQUEST,

    graph:
      PERMISSIONS.VIEW_GRAPH,

    approvals:
      PERMISSIONS.REVIEW_APPROVAL,

    activity:
      PERMISSIONS.VIEW_ACTIVITY,

    audit:
      PERMISSIONS.VIEW_AUDIT,

    notifications:
      PERMISSIONS.VIEW_NOTIFICATIONS,

    users:
      PERMISSIONS.MANAGE_USERS,

    policies:
      PERMISSIONS.MANAGE_POLICIES,

    resources:
      PERMISSIONS.MANAGE_RESOURCES,
  };

  const permission =
    pagePermissions[page];

  if (!permission) {
    return false;
  }

  return hasPermission(
    role,
    permission
  );
}