export const APPROVAL_HIERARCHY = Object.freeze([
  'Student',
  'TG',
  'CA',
  'HOD',
  'Dean',
  'Principal',
]);

export const REQUEST_ROLES = Object.freeze([
  'Student',
  'TG',
  'CA',
  'HOD',
  'Dean',
]);

export const REVIEWER_ROLES = Object.freeze([
  'TG',
  'CA',
  'HOD',
  'Dean',
  'Principal',
]);

export const ROLE_LABELS = Object.freeze({
  Student: 'Student',
  TG: 'Teacher Guardian',
  CA: 'Class Advisor',
  HOD: 'Head of Department',
  Dean: 'Dean',
  Principal: 'Principal',
  Admin: 'Administrator',
});

export function getRoleRank(role) {
  return APPROVAL_HIERARCHY.indexOf(role);
}

export function canSubmitRequest(role) {
  return REQUEST_ROLES.includes(role);
}

export function canReviewRequests(role) {
  return REVIEWER_ROLES.includes(role);
}

export function getNextAuthority(role) {
  const rank = getRoleRank(role);

  if (rank < 0) {
    return null;
  }

  return APPROVAL_HIERARCHY[rank + 1] || null;
}

export function isHigherAuthority(
  reviewerRole,
  requesterRole
) {
  const reviewerRank = getRoleRank(reviewerRole);
  const requesterRank = getRoleRank(requesterRole);

  return (
    reviewerRank >= 0 &&
    requesterRank >= 0 &&
    reviewerRank > requesterRank
  );
}

export function resolveApprovalPolicy({
  request,
  role,
  scenario = null,
}) {
  if (!canSubmitRequest(role)) {
    throw new Error(
      'This role cannot submit requests.'
    );
  }

  const description = String(request || '')
    .trim()
    .toLowerCase();

  const initialAuthority = getNextAuthority(role);

  let minimumAuthority = 'HOD';
  let policyName = 'General institutional request';

  if (
    /\b(hackathon|competition|technical fest)\b/
      .test(description)
  ) {
    minimumAuthority = 'HOD';
    policyName = 'Hackathon and competition permission';
  } else if (
    /\b(interdepartmental|conference|intercollegiate event)\b/
      .test(description)
  ) {
    minimumAuthority = 'Dean';
    policyName = 'Academic and institutional event';
  } else if (
    /\b(major expenditure|capital expenditure|institutional purchase)\b/
      .test(description)
  ) {
    minimumAuthority = 'Principal';
    policyName = 'Institutional expenditure';
  } else if (
    /\b(industrial visit|workshop|seminar|equipment)\b/
      .test(description)
  ) {
    minimumAuthority = 'HOD';
    policyName = 'Departmental activity';
  } else if (
    /\b(class activity|class event)\b/
      .test(description)
  ) {
    minimumAuthority = 'CA';
    policyName = 'Class-level activity';
  } else if (
    /\b(leave|absence|mentoring)\b/
      .test(description)
  ) {
    minimumAuthority = 'TG';
    policyName = 'Student-level permission';
  }

  if (scenario === 'A') {
    minimumAuthority = 'HOD';
    policyName = 'Departmental workshop';
  }

  if (scenario === 'C') {
    minimumAuthority = 'Dean';
    policyName = 'Resource conflict authorization';
  }

  if (
    getRoleRank(minimumAuthority) <
    getRoleRank(initialAuthority)
  ) {
    minimumAuthority = initialAuthority;
  }

  return {
    initialAuthority,
    minimumAuthority,
    policyName,
    isDemo: true,
  };
}

export function canGrantFinalApproval(
  reviewerRole,
  policy
) {
  if (
    !canReviewRequests(reviewerRole) ||
    !policy?.minimumAuthority
  ) {
    return false;
  }

  const minimumRank = getRoleRank(
    policy.minimumAuthority
  );

  return (
    minimumRank >= 0 &&
    getRoleRank(reviewerRole) >= minimumRank
  );
}

export function getAvailableDecisions(
  approval,
  reviewerRole,
  reviewerId
) {
  const unavailable = {
    approve: false,
    forward: false,
    reject: false,
    nextAuthority: null,
  };

  if (
    !approval ||
    approval.status !== 'pending' ||
    !canReviewRequests(reviewerRole) ||
    approval.requiredRole !== reviewerRole ||
    !reviewerId ||
    !approval.requesterId ||
    approval.requesterId === reviewerId ||
    !isHigherAuthority(
      reviewerRole,
      approval.requesterRole
    )
  ) {
    return unavailable;
  }

  const nextAuthority =
    getNextAuthority(reviewerRole);

  return {
    approve: canGrantFinalApproval(
      reviewerRole,
      approval.approvalPolicy
    ),
    forward: Boolean(nextAuthority),
    reject: true,
    nextAuthority,
  };
}

export function validateApprovalDecision({
  approval,
  decision,
  action,
}) {
  if (!approval) {
    throw new Error(
      'Approval request does not exist.'
    );
  }

  if (
    approval.plan_hash !== decision.plan_hash
  ) {
    throw new Error(
      'Plan hash mismatch.'
    );
  }

  const available = getAvailableDecisions(
    approval,
    decision.role,
    decision.reviewerId
  );

  if (!available[action]) {
    if (action === 'approve') {
      throw new Error(
        'Final approval is not permitted at this authority level.'
      );
    }

    throw new Error(
      'This approval action is not authorized.'
    );
  }

  if (
    action === 'reject' &&
    !decision.reason?.trim()
  ) {
    throw new Error(
      'A rejection reason is required.'
    );
  }

  return available;
}

export function createDecisionRecord({
  decision,
  action,
  nextAuthority = null,
}) {
  return {
    role: decision.role,
    reviewerId: decision.reviewerId,
    action,
    nextAuthority,
    reason: decision.reason?.trim() || '',
    timestamp: new Date().toISOString(),
  };
}