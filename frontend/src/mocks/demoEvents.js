import {
  canSubmitRequest,
  resolveApprovalPolicy,
  validateApprovalDecision,
  createDecisionRecord,
} from '../utils/approvalHierarchy';

import {
  createSharedDemoStore,
} from '../utils/sharedDemoStore';

export const EVENT_TYPES = Object.freeze({
  WORKFLOW_CREATED: 'workflow.created',
  WORKFLOW_UPDATED: 'workflow.updated',
  WORKFLOW_COMPLETED: 'workflow.completed',
  WORKFLOW_FAILED: 'workflow.failed',

  NODE_UPDATED: 'node.updated',

  POLICY_VIOLATION: 'policy.violation',
  RESOURCE_CONFLICT: 'resource.conflict',

  REPLAN_STARTED: 'replan.started',
  REPLAN_COMPLETED: 'replan.completed',

  APPROVAL_REQUIRED: 'approval.required',
  APPROVAL_APPROVED: 'approval.approved',
  APPROVAL_FORWARDED: 'approval.forwarded',
  APPROVAL_REJECTED: 'approval.rejected',

  BOOKING_CREATED: 'booking.created',
  BUDGET_UPDATED: 'budget.updated',
  TRANSACTION_CREATED: 'transaction.created',

  AUDIT_CREATED: 'audit.created',

  SYSTEM_RESET: 'system.reset',
  HEARTBEAT: 'heartbeat',
});

export const NODE_STATUS = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  COMPLETED: 'completed',
  PENDING: 'pending',
  FAILED: 'failed',
});

export const AGENTS = Object.freeze({
  planner: 'AI Planner',
  validator: 'DAG Validator',
  policy: 'Policy Engine',
  approval: 'Human Approval',
  executor: 'Execution Engine',
});

export const DEMO_SCENARIOS = Object.freeze({
  A: {
    id: 'A',
    title: 'Successful Workflow',
    requiredRole: 'HOD',
    resource: 'Seminar Hall',
    budget: 20000,
    allocatedBudget: 50000,
    requiresReplanning: false,
    policyViolation: false,
  },

  B: {
    id: 'B',
    title: 'Policy Violation',
    requiredRole: null,
    resource: null,
    budget: 0,
    allocatedBudget: 0,
    requiresReplanning: false,
    policyViolation: true,
  },

  C: {
    id: 'C',
    title: 'Resource Conflict',
    requiredRole: 'Dean',
    resource: 'Seminar Hall',
    budget: 0,
    allocatedBudget: 0,
    requiresReplanning: true,
    policyViolation: false,
  },
});

export const DEMO_CITATIONS = Object.freeze([
  {
    id: 'DEMO-POLICY-01',
    title: 'Departmental Authorization',
    description:
      'Institutional events require authorization from the assigned reviewing authority.',
  },

  {
    id: 'DEMO-POLICY-02',
    title: 'Budget Allocation',
    description:
      'Requested funds must be validated before workflow execution.',
  },

  {
    id: 'DEMO-POLICY-03',
    title: 'Resource Availability',
    description:
      'Institutional resources must be available before reservation.',
  },

  {
    id: 'DEMO-POLICY-04',
    title: 'Dynamic Approval Authority',
    description:
      'Requests may receive final approval only from an authorized institutional authority.',
  },

  {
    id: 'DEMO-POLICY-05',
    title: 'Separation of Duties',
    description:
      'Requesters cannot authorize their own requests.',
  },
]);

const DEMO_ACCOUNT_IDS = Object.freeze({
  Student: 'STU001',
  TG: 'TG001',
  CA: 'CA001',
  HOD: 'HOD001',
  Dean: 'DEAN001',
  Principal: 'PRINCIPAL001',
  Admin: 'ADMIN001',
});

const clone = (value) =>
  structuredClone(value);

const now = () =>
  new Date().toISOString();

export const delay = (ms) =>
  new Promise((resolve) =>
    setTimeout(resolve, ms)
  );

export async function generatePlanHash(plan) {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      'Web Crypto requires localhost or HTTPS.'
    );
  }

  const encoded = new TextEncoder().encode(
    JSON.stringify(plan)
  );

  const buffer = await crypto.subtle.digest(
    'SHA-256',
    encoded
  );

  return Array.from(new Uint8Array(buffer))
    .map((byte) =>
      byte.toString(16).padStart(2, '0')
    )
    .join('');
}

function createInitialWorkflow() {
  return {
    requestId: null,
    status: 'idle',
    message: 'Demo mode — no real transactions',
    nodeStatuses: {},
    isReplanning: false,
    totalRequests: 0,
    completedRequests: 0,
    failedRequests: 0,
  };
}

function createInitialDatabase() {
  return {
    bookings: [],
    budgets: [],
    transactions: [],
    auditLogs: [],
    approvals: [],
  };
}

function createInitialState() {
  return {
    requestCounter: 0,
    recordCounter: 0,
    busy: false,
    activeApprovalId: null,
    workflow: createInitialWorkflow(),
    database: createInitialDatabase(),
  };
}

function getDemoIdentity(role, suppliedId) {
  const expectedId = DEMO_ACCOUNT_IDS[role];

  if (!expectedId) {
    throw new Error(
      'Unknown institutional role.'
    );
  }

  let session;

  try {
    session = JSON.parse(
      sessionStorage.getItem(
        'autonomous-demo-session'
      ) || 'null'
    );
  } catch {
    throw new Error(
      'Invalid demo session. Please sign in again.'
    );
  }

  const authenticatedAt = Date.parse(
    session?.authenticatedAt
  );

  const sessionAge =
    Date.now() - authenticatedAt;

  if (
    !session ||
    session.role !== role ||
    session.id !== expectedId ||
    !Number.isFinite(authenticatedAt) ||
    sessionAge < 0 ||
    sessionAge >= 8 * 60 * 60 * 1000
  ) {
    throw new Error(
      'Your demo session is invalid or expired.'
    );
  }

  if (
    suppliedId &&
    suppliedId !== session.id
  ) {
    throw new Error(
      'Authenticated account mismatch.'
    );
  }

  return session.id;
}

export function createDemoEventBus() {
  const listeners = new Set();

  let sequence = 0;

  const emit = (
    type,
    data = {},
    requestId = null
  ) => {
    sequence += 1;

    const event = {
      id: `EVENT-${String(sequence).padStart(
        6,
        '0'
      )}`,

      sequence,
      type,
      requestId,
      timestamp: now(),
      source: 'demo',
      data,
    };

    listeners.forEach((listener) => {
      try {
        listener(clone(event));
      } catch (error) {
        console.error(
          'Demo event listener failed:',
          error
        );
      }
    });

    return event;
  };

  const subscribe = (listener) => {
    if (typeof listener !== 'function') {
      throw new TypeError(
        'Event listener must be a function.'
      );
    }

    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  };

  return {
    emit,
    subscribe,
  };
}

export function createDemoBackend() {
  const eventBus = createDemoEventBus();

  const sharedStore =
    createSharedDemoStore();

  let state =
    sharedStore.read()?.state ||
    createInitialState();

  let heartbeatTimer = null;

  let operationRunning = false;

  const getWorkflow = () =>
    state.workflow;

  const getDatabase = () =>
    state.database;

  const getActiveApproval = () =>
    getDatabase().approvals.find(
      (item) =>
        item.id === state.activeApprovalId
    ) || null;

  const getSnapshot = () => {
    if (!operationRunning) {
      const sharedState =
        sharedStore.read()?.state;

      if (sharedState) {
        state = sharedState;
      }
    }

    return {
      isDemo: true,
      isConnected: false,
      isExecuting: state.busy,
      workflow: clone(state.workflow),
      ...clone(state.database),
    };
  };

  const persistState = () => {
    sharedStore.write(state);
  };

  const emit = (
    type,
    data = {},
    requestId = state.workflow.requestId
  ) => {
    return eventBus.emit(
      type,
      clone(data),
      requestId
    );
  };

  const publish = (
    type,
    data = {},
    requestId = state.workflow.requestId
  ) => {
    persistState();

    return emit(
      type,
      data,
      requestId
    );
  };

  const unsubscribeSharedStore =
    sharedStore.subscribe(
      (incomingState) => {
        if (operationRunning) {
          return;
        }

        state = clone(incomingState);

        emit(
          EVENT_TYPES.SYSTEM_RESET,
          getSnapshot(),
          null
        );
      }
    );

  const nextRecordId = (prefix) => {
    state.recordCounter += 1;

    return `${prefix}-${String(
      state.recordCounter
    ).padStart(5, '0')}`;
  };

  const updateWorkflow = (changes) => {
    Object.assign(
      getWorkflow(),
      changes
    );

    publish(
      EVENT_TYPES.WORKFLOW_UPDATED,
      {
        ...changes,
        isExecuting: state.busy,
      }
    );
  };

  const addAuditLog = (
    actor,
    action,
    status,
    message
  ) => {
    const log = {
      id: nextRecordId('LOG'),
      requestId:
        getWorkflow().requestId,
      actor,
      action,
      status,
      message,
      timestamp: now(),
    };

    getDatabase().auditLogs.unshift(log);

    publish(
      EVENT_TYPES.AUDIT_CREATED,
      log
    );

    return log;
  };

  const addTransaction = (
    action,
    status,
    amount = null
  ) => {
    const transaction = {
      id: nextRecordId('TXN'),
      requestId:
        getWorkflow().requestId,
      action,
      amount,
      status,
      timestamp: now(),
    };

    getDatabase().transactions.unshift(
      transaction
    );

    publish(
      EVENT_TYPES.TRANSACTION_CREATED,
      transaction
    );

    return transaction;
  };

  const updateNode = (id, status) => {
    getWorkflow().nodeStatuses = {
      ...getWorkflow().nodeStatuses,
      [id]: status,
    };

    publish(
      EVENT_TYPES.NODE_UPDATED,
      {
        nodeId: id,
        status,
      }
    );

    const messages = {
      running:
        'Agent started processing.',

      completed:
        'Agent completed successfully.',

      pending:
        'Waiting for human authorization.',

      failed:
        'Agent operation failed or was rejected.',
    };

    if (status !== NODE_STATUS.IDLE) {
      addAuditLog(
        AGENTS[id] || id,

        `${AGENTS[id] || id} — ${status}`,

        status === NODE_STATUS.COMPLETED
          ? 'success'
          : status,

        messages[status] ||
          'Agent status updated.'
      );
    }
  };

  const runNode = async (
    id,
    duration = 1200
  ) => {
    updateNode(
      id,
      NODE_STATUS.RUNNING
    );

    await delay(duration);

    updateNode(
      id,
      NODE_STATUS.COMPLETED
    );
  };

  const saveDecision = (item) => {
    state.activeApprovalId = item.id;

    getDatabase().approvals =
      getDatabase().approvals.map(
        (approval) =>
          approval.id === item.id
            ? item
            : approval
      );
  };

  const recoverInterruptedWorkflow = () => {
    if (!state.busy) {
      return;
    }

    state.busy = false;

    const activeApproval =
      getActiveApproval();

    if (
      activeApproval?.status === 'pending'
    ) {
      updateWorkflow({
        status: 'pending_approval',
        isReplanning: false,

        message:
          `Workflow awaiting authorization from ${activeApproval.requiredRole}.`,
      });

      addAuditLog(
        'System',
        'Interrupted operation recovered',
        'info',
        'Pending approval restored from the shared demo database.'
      );

      return;
    }

    if (
      ['completed', 'failed', 'rejected']
        .includes(getWorkflow().status)
    ) {
      updateWorkflow({
        isReplanning: false,
      });

      return;
    }

    if (
      activeApproval?.status === 'approved'
    ) {
      const requestId = activeApproval.id;

      getDatabase().bookings =
        getDatabase().bookings.filter(
          (item) =>
            item.requestId !== requestId
        );

      getDatabase().budgets =
        getDatabase().budgets.filter(
          (item) =>
            item.requestId !== requestId
        );

      getDatabase().transactions =
        getDatabase().transactions.filter(
          (item) =>
            item.requestId !== requestId
        );

      addTransaction(
        'Interrupted execution rollback',
        'rolled_back'
      );

      updateNode(
        'executor',
        NODE_STATUS.FAILED
      );
    }

    updateWorkflow({
      status: 'failed',
      isReplanning: false,

      failedRequests:
        getWorkflow().failedRequests + 1,

      message:
        'Interrupted workflow recovered — execution stopped.',
    });

    addAuditLog(
      'System',
      'Interrupted workflow recovered',
      'failed',
      'The previous browser operation was interrupted. No automatic execution retry was performed.'
    );

    publish(
      EVENT_TYPES.SYSTEM_RESET,
      getSnapshot(),
      null
    );
  };

  const runExclusive = async (
    operation
  ) => {
    if (operationRunning) {
      throw new Error(
        'Another operation is already running in this tab.'
      );
    }

    operationRunning = true;

    try {
      return await sharedStore.runExclusive(
        async (latestState) => {
          state = latestState
            ? clone(latestState)
            : createInitialState();

          recoverInterruptedWorkflow();

          try {
            return await operation();
          } finally {
            persistState();
          }
        }
      );

    } finally {
      operationRunning = false;

      state =
        sharedStore.read()?.state ||
        state;

      emit(
        EVENT_TYPES.SYSTEM_RESET,
        getSnapshot(),
        null
      );
    }
  };

  const getScenario = (id) =>
    DEMO_SCENARIOS[id] || {
      id: null,
      title: 'Custom Request',
      requiredRole: 'HOD',
      resource: null,
      budget: 0,
      allocatedBudget: 0,
      requiresReplanning: false,
      policyViolation: false,
    };

  const normalizeAttachments = (
    attachments
  ) => {
    if (!Array.isArray(attachments)) {
      return [];
    }

    if (attachments.length > 5) {
      throw new Error(
        'Maximum five attachments allowed.'
      );
    }

    return attachments.map((file) => {
      const name = String(
        file.name || ''
      ).trim();

      const size = Number(file.size);

      const extension = name
        .split('.')
        .pop()
        .toLowerCase();

      const allowedExtensions = [
        'pdf',
        'doc',
        'docx',
        'png',
        'jpg',
        'jpeg',
        'webp',
      ];

      if (
        !name ||
        !allowedExtensions.includes(extension) ||
        !Number.isFinite(size) ||
        size <= 0 ||
        size > 10 * 1024 * 1024
      ) {
        throw new Error(
          'Invalid supporting document.'
        );
      }

      return {
        name,
        size,
        type: String(file.type || ''),
        lastModified:
          Number(file.lastModified) || 0,
        isMetadataOnly: true,
      };
    });
  };

  const createExecutionRecords = (item) => {
    const plan = item.plan;

    if (!plan.resource) {
      addAuditLog(
        'Execution Engine',
        'Custom request simulation completed',
        'success',
        'No predefined resource or budget operations.'
      );

      return;
    }

    const existingBooking =
      getDatabase().bookings.some(
        (booking) =>
          booking.requestId === item.id
      );

    if (existingBooking) {
      throw new Error(
        'Execution records already exist.'
      );
    }

    if (
      plan.budget >
      plan.allocatedBudget
    ) {
      throw new Error(
        'Requested budget exceeds allocation.'
      );
    }

    const booking = {
      id: `BOOK-${item.id}`,
      requestId: item.id,
      resource: plan.resource,
      startTime: plan.startTime,
      endTime: plan.endTime,
      status: 'confirmed',
      createdAt: now(),
    };

    getDatabase().bookings.unshift(
      booking
    );

    publish(
      EVENT_TYPES.BOOKING_CREATED,
      booking
    );

    addTransaction(
      'Simulated seminar hall reservation',
      'completed'
    );

    addAuditLog(
      'Execution Engine',
      'Resource booking confirmed',
      'success',
      `Simulated reservation for ${item.id}.`
    );

    if (plan.budget > 0) {
      const budget = {
        id: `BUD-${item.id}`,
        requestId: item.id,

        department:
          'AI & ML — Demo Event Budget',

        allocated: plan.allocatedBudget,
        frozen: 0,
        utilized: plan.budget,
        status: 'completed',
        createdAt: now(),
      };

      getDatabase().budgets.unshift(
        budget
      );

      publish(
        EVENT_TYPES.BUDGET_UPDATED,
        budget
      );

      addTransaction(
        'Simulated budget allocation',
        'completed',
        plan.budget
      );

      addAuditLog(
        'Execution Engine',
        'Budget utilized',
        'success',

        `Simulated utilization of ₹${plan.budget.toLocaleString(
          'en-IN'
        )}.`
      );
    }
  };

  const submitRequest = async (payload) => {
    if (!canSubmitRequest(payload?.role)) {
      throw new Error(
        'Your institutional role cannot submit requests.'
      );
    }

    const request = String(
      payload.request || ''
    ).trim();

    if (!request) {
      throw new Error(
        'Please enter a valid request.'
      );
    }

    if (request.length > 2000) {
      throw new Error(
        'Request exceeds 2000 characters.'
      );
    }

    const requesterId = getDemoIdentity(
      payload.role,
      payload.requesterId
    );

    const attachments =
      normalizeAttachments(
        payload.attachments
      );

    return runExclusive(async () => {
      if (state.busy) {
        throw new Error(
          'A workflow is already running.'
        );
      }

      if (
        getActiveApproval()?.status ===
        'pending'
      ) {
        throw new Error(
          'A workflow is awaiting approval.'
        );
      }

      const scenario = getScenario(
        payload.scenario
      );

      const approvalPolicy =
        resolveApprovalPolicy({
          request,
          role: payload.role,
          scenario: scenario.id,
        });

      state.busy = true;
      state.activeApprovalId = null;
      state.requestCounter += 1;

      const requestId =
        `DEMO-${String(
          state.requestCounter
        ).padStart(3, '0')}`;

      const createdAt = now();

      let currentStage = 'planner';

      try {
        updateWorkflow({
          requestId,
          status: 'running',
          nodeStatuses: {},
          isReplanning: false,

          totalRequests:
            getWorkflow().totalRequests + 1,

          message:
            'AI Planner is generating the workflow...',
        });

        emit(
          EVENT_TYPES.WORKFLOW_CREATED,
          {
            id: requestId,
            request,
            scenario: scenario.id,
            requesterId,
            requesterRole: payload.role,
            attachments,
            createdAt,
          }
        );

        addAuditLog(
          payload.role,
          'Workflow request submitted',
          'info',
          request
        );

        if (attachments.length > 0) {
          addAuditLog(
            payload.role,
            'Supporting documents attached',
            'info',

            `${attachments.length} document metadata records attached. File contents are not uploaded in demo mode.`
          );
        }

        await runNode('planner');

        currentStage = 'validator';

        updateWorkflow({
          message:
            'Validating workflow dependencies...',
        });

        await runNode('validator');

        currentStage = 'policy';

        updateWorkflow({
          message:
            'Checking institutional policies...',
        });

        updateNode(
          'policy',
          NODE_STATUS.RUNNING
        );

        await delay(1200);

        if (scenario.policyViolation) {
          updateNode(
            'policy',
            NODE_STATUS.FAILED
          );

          emit(
            EVENT_TYPES.POLICY_VIOLATION,
            {
              message:
                'Mandatory institutional approval is missing.',
            }
          );

          addAuditLog(
            'Policy Engine',
            'Institutional policy violation',
            'failed',
            'Simulated policy violation detected.'
          );

          addAuditLog(
            'Execution Engine',
            'Execution blocked',
            'info',
            'No transactions were performed.'
          );

          updateWorkflow({
            status: 'failed',

            failedRequests:
              getWorkflow().failedRequests + 1,

            message:
              'Policy validation failed — execution blocked.',
          });

          emit(
            EVENT_TYPES.WORKFLOW_FAILED,
            {
              reason: 'policy_violation',
            }
          );

          return {
            requestId,
            status: 'failed',
          };
        }

        if (scenario.requiresReplanning) {
          updateNode(
            'policy',
            NODE_STATUS.FAILED
          );

          emit(
            EVENT_TYPES.RESOURCE_CONFLICT,
            {
              resource: scenario.resource,

              message:
                'Requested resource is unavailable in the demo.',
            }
          );

          updateWorkflow({
            isReplanning: true,

            message:
              'Resource conflict detected — generating an alternative plan...',
          });

          emit(
            EVENT_TYPES.REPLAN_STARTED
          );

          addAuditLog(
            'Policy Engine',
            'Resource conflict detected',
            'conflict',
            'Requested seminar hall slot is unavailable.'
          );

          addAuditLog(
            'AI Planner',
            'Automatic replanning initiated',
            'running',
            'Generating an alternative plan.'
          );

          await delay(1500);

          updateWorkflow({
            nodeStatuses: {},
          });

          currentStage = 'planner';

          await runNode('planner');

          currentStage = 'validator';

          await runNode('validator');

          currentStage = 'policy';

          await runNode('policy');

          updateWorkflow({
            isReplanning: false,
          });

          emit(
            EVENT_TYPES.REPLAN_COMPLETED
          );

          addAuditLog(
            'AI Planner',
            'Replanning completed',
            'success',
            'Alternative seminar hall slot selected.'
          );

        } else {
          updateNode(
            'policy',
            NODE_STATUS.COMPLETED
          );
        }

        addAuditLog(
          'Policy Engine',
          'Approval policy resolved',
          'success',

          `${approvalPolicy.policyName}. Initial authority: ${approvalPolicy.initialAuthority}. Minimum final authority: ${approvalPolicy.minimumAuthority}.`
        );

        currentStage = 'approval';

        const startTime = new Date();

        startTime.setDate(
          startTime.getDate() + 1
        );

        startTime.setHours(
          scenario.requiresReplanning
            ? 14
            : 10,
          0,
          0,
          0
        );

        const endTime = new Date(
          startTime.getTime() +
          2 * 60 * 60 * 1000
        );

        const plan = {
          id: requestId,
          request,
          scenario: scenario.id,

          requesterId,
          requesterRole: payload.role,

          requiredRole:
            approvalPolicy.initialAuthority,

          minimumAuthority:
            approvalPolicy.minimumAuthority,

          approvalPolicy: clone(
            approvalPolicy
          ),

          attachments: clone(
            attachments
          ),

          replanned:
            scenario.requiresReplanning,

          resource: scenario.resource,
          budget: scenario.budget,

          allocatedBudget:
            scenario.allocatedBudget,

          startTime: scenario.resource
            ? startTime.toISOString()
            : null,

          endTime: scenario.resource
            ? endTime.toISOString()
            : null,

          tasks: [
            'generate_plan',
            'validate_dependencies',
            'validate_policies',
            'obtain_human_approval',
            'execute_workflow',
          ],

          createdAt,
        };

        const planHash =
          await generatePlanHash(plan);

        const approval = {
          id: requestId,
          request: plan.request,
          scenario: plan.scenario,

          requestedBy: payload.role,
          requesterId,
          requesterRole: payload.role,

          requiredRole:
            approvalPolicy.initialAuthority,

          minimumAuthority:
            approvalPolicy.minimumAuthority,

          approvalPolicy: clone(
            approvalPolicy
          ),

          approvalHistory: [],

          attachments: clone(
            attachments
          ),

          createdAt,
          updatedAt: createdAt,

          status: 'pending',

          plan_hash: planHash,
          plan,

          citations: clone(
            DEMO_CITATIONS
          ),

          reviewedBy: null,
          reviewedAt: null,
          reason: '',

          isDemo: true,
        };

        state.activeApprovalId =
          approval.id;

        getDatabase().approvals.unshift(
          approval
        );

        updateNode(
          'approval',
          NODE_STATUS.PENDING
        );

        publish(
          EVENT_TYPES.APPROVAL_REQUIRED,
          approval
        );

        addAuditLog(
          'System',
          'Human authorization requested',
          'pending',

          `Workflow requires ${approval.requiredRole} approval.`
        );

        updateWorkflow({
          status: 'pending_approval',

          message:
            `Workflow awaiting authorization from ${approval.requiredRole}.`,
        });

        return {
          requestId,
          status: 'pending_approval',
          approval: clone(approval),
        };

      } catch (error) {
        state.activeApprovalId = null;

        getDatabase().approvals =
          getDatabase().approvals.filter(
            (item) =>
              item.id !== requestId
          );

        updateNode(
          currentStage,
          NODE_STATUS.FAILED
        );

        addAuditLog(
          'System',
          'Workflow processing failed',
          'failed',
          error.message
        );

        updateWorkflow({
          status: 'failed',

          failedRequests:
            getWorkflow().failedRequests + 1,

          message:
            'Workflow failed — unable to continue.',
        });

        emit(
          EVENT_TYPES.WORKFLOW_FAILED,
          {
            reason: error.message,
          }
        );

        throw error;

      } finally {
        state.busy = false;

        updateWorkflow({
          isReplanning: false,
        });
      }
    });
  };

  const validateDecision = (
    decision,
    action
  ) => {
    if (state.busy) {
      throw new Error(
        'Another workflow operation is in progress.'
      );
    }

    const item = getActiveApproval();

    if (
      !item ||
      item.status !== 'pending' ||
      item.id !== decision.id
    ) {
      throw new Error(
        'Approval request is no longer pending.'
      );
    }

    const reviewerId = getDemoIdentity(
      decision.role,
      decision.reviewerId
    );

    const verifiedDecision = {
      ...decision,
      reviewerId,
    };

    const available =
      validateApprovalDecision({
        approval: item,
        decision: verifiedDecision,
        action,
      });

    return {
      item,
      decision: verifiedDecision,
      available,
    };
  };

  const verifyPlanIntegrity = async (
    item
  ) => {
    const verifiedHash =
      await generatePlanHash(
        item.plan
      );

    if (
      verifiedHash !== item.plan_hash
    ) {
      throw new Error(
        'Plan integrity verification failed.'
      );
    }

    if (
      item.requesterId !==
        item.plan.requesterId ||

      item.requesterRole !==
        item.plan.requesterRole ||

      JSON.stringify(
        item.approvalPolicy
      ) !== JSON.stringify(
        item.plan.approvalPolicy
      )
    ) {
      throw new Error(
        'Approval policy integrity verification failed.'
      );
    }

    addAuditLog(
      'System',
      'Plan integrity verified',
      'success',
      'SHA-256 fingerprint matches.'
    );
  };

  const forwardRequest = async (
    decision
  ) => {
    return runExclusive(async () => {
      const {
        item,
        decision: verifiedDecision,
        available,
      } = validateDecision(
        decision,
        'forward'
      );

      const nextAuthority =
        available.nextAuthority;

      if (!nextAuthority) {
        throw new Error(
          'No higher authority is available.'
        );
      }

      state.busy = true;

      try {
        updateWorkflow({
          message:
            'Verifying authorization before forwarding...',
        });

        await verifyPlanIntegrity(
          item
        );

        const historyRecord =
          createDecisionRecord({
            decision: verifiedDecision,
            action: 'forwarded',
            nextAuthority,
          });

        const forwardedItem = {
          ...item,

          requiredRole: nextAuthority,

          status: 'pending',

          approvalHistory: [
            ...(item.approvalHistory || []),
            historyRecord,
          ],

          updatedAt: now(),

          reviewedBy: null,
          reviewedAt: null,
          reason: '',
        };

        saveDecision(
          forwardedItem
        );

        publish(
          EVENT_TYPES.APPROVAL_FORWARDED,
          forwardedItem
        );

        publish(
          EVENT_TYPES.APPROVAL_REQUIRED,
          forwardedItem
        );

        addAuditLog(
          verifiedDecision.role,
          'Request endorsed and forwarded',
          'success',

          `Request ${item.id} forwarded to ${nextAuthority}.`
        );

        addAuditLog(
          'System',
          'Human authorization requested',
          'pending',

          `Workflow now requires ${nextAuthority} authorization.`
        );

        updateWorkflow({
          status: 'pending_approval',

          message:
            `Workflow awaiting authorization from ${nextAuthority}.`,
        });

        return {
          requestId: item.id,
          status: 'pending_approval',
          requiredRole: nextAuthority,
          approval: clone(forwardedItem),
        };

      } catch (error) {
        addAuditLog(
          'System',
          'Request forwarding failed',
          'failed',
          error.message
        );

        throw error;

      } finally {
        state.busy = false;

        updateWorkflow({});
      }
    });
  };

  const approveRequest = async (
    decision
  ) => {
    return runExclusive(async () => {
      const {
        item,
        decision: verifiedDecision,
      } = validateDecision(
        decision,
        'approve'
      );

      state.busy = true;

      let approvalAccepted = false;

      let executionBackup = null;

      try {
        updateWorkflow({
          message:
            'Verifying workflow integrity...',
        });

        await verifyPlanIntegrity(
          item
        );

        const historyRecord =
          createDecisionRecord({
            decision: verifiedDecision,
            action: 'approved',
          });

        const approvedItem = {
          ...item,

          status: 'approved',

          approvalHistory: [
            ...(item.approvalHistory || []),
            historyRecord,
          ],

          reviewedBy:
            verifiedDecision.role,

          reviewerId:
            verifiedDecision.reviewerId,

          reviewedAt: now(),
          updatedAt: now(),

          reason:
            verifiedDecision.reason?.trim() ||
            '',
        };

        saveDecision(
          approvedItem
        );

        approvalAccepted = true;

        publish(
          EVENT_TYPES.APPROVAL_APPROVED,
          approvedItem
        );

        updateNode(
          'approval',
          NODE_STATUS.COMPLETED
        );

        addAuditLog(
          verifiedDecision.role,
          'Final workflow approval granted',
          'approved',

          `Request ${item.id} authorized. No further approval is required.`
        );

        updateWorkflow({
          status: 'executing',

          message:
            'Executing simulated transactions...',
        });

        updateNode(
          'executor',
          NODE_STATUS.RUNNING
        );

        executionBackup = {
          bookings: clone(
            getDatabase().bookings
          ),

          budgets: clone(
            getDatabase().budgets
          ),

          transactions: clone(
            getDatabase().transactions
          ),
        };

        await delay(2000);

        createExecutionRecords(
          approvedItem
        );

        updateNode(
          'executor',
          NODE_STATUS.COMPLETED
        );

        addAuditLog(
          'System',
          'Workflow execution completed',
          'success',

          `Simulation ${item.id} completed successfully.`
        );

        updateWorkflow({
          status: 'completed',

          completedRequests:
            getWorkflow().completedRequests + 1,

          message:
            'Workflow simulation completed successfully.',
        });

        emit(
          EVENT_TYPES.WORKFLOW_COMPLETED,
          {
            id: item.id,
          }
        );

        return {
          requestId: item.id,
          status: 'completed',
        };

      } catch (error) {
        if (approvalAccepted) {
          if (executionBackup) {
            getDatabase().bookings =
              executionBackup.bookings;

            getDatabase().budgets =
              executionBackup.budgets;

            getDatabase().transactions =
              executionBackup.transactions;

            addTransaction(
              'Simulated execution rollback',
              'rolled_back'
            );

            addAuditLog(
              'Execution Engine',
              'Execution rolled back',
              'rolled_back',
              'Simulated resource and financial changes were reverted.'
            );
          }

          updateNode(
            'executor',
            NODE_STATUS.FAILED
          );

          updateWorkflow({
            status: 'failed',

            failedRequests:
              getWorkflow().failedRequests + 1,

            message:
              'Simulated execution failed.',
          });

          emit(
            EVENT_TYPES.WORKFLOW_FAILED,
            {
              reason: error.message,
            }
          );

          publish(
            EVENT_TYPES.SYSTEM_RESET,
            getSnapshot(),
            null
          );

        } else {
          updateWorkflow({
            status: 'pending_approval',

            message:
              'Authorization blocked — plan verification failed.',
          });
        }

        addAuditLog(
          'System',
          'Approval or execution failed',
          'failed',
          error.message
        );

        throw error;

      } finally {
        state.busy = false;

        updateWorkflow({});
      }
    });
  };

  const rejectRequest = async (
    decision
  ) => {
    return runExclusive(async () => {
      const {
        item,
        decision: verifiedDecision,
      } = validateDecision(
        decision,
        'reject'
      );

      state.busy = true;

      try {
        updateWorkflow({
          message:
            'Processing workflow rejection...',
        });

        await verifyPlanIntegrity(
          item
        );

        const historyRecord =
          createDecisionRecord({
            decision: verifiedDecision,
            action: 'rejected',
          });

        const rejectedItem = {
          ...item,

          status: 'rejected',

          approvalHistory: [
            ...(item.approvalHistory || []),
            historyRecord,
          ],

          reviewedBy:
            verifiedDecision.role,

          reviewerId:
            verifiedDecision.reviewerId,

          reviewedAt: now(),
          updatedAt: now(),

          reason:
            verifiedDecision.reason.trim(),
        };

        saveDecision(
          rejectedItem
        );

        publish(
          EVENT_TYPES.APPROVAL_REJECTED,
          rejectedItem
        );

        updateNode(
          'approval',
          NODE_STATUS.FAILED
        );

        updateNode(
          'executor',
          NODE_STATUS.IDLE
        );

        addAuditLog(
          verifiedDecision.role,
          'Workflow rejected',
          'rejected',
          verifiedDecision.reason.trim()
        );

        addAuditLog(
          'Execution Engine',
          'Execution blocked',
          'info',
          'No resource bookings or budget transactions were performed.'
        );

        updateWorkflow({
          status: 'rejected',

          failedRequests:
            getWorkflow().failedRequests + 1,

          message:
            `Workflow rejected by ${verifiedDecision.role} — execution blocked.`,
        });

        emit(
          EVENT_TYPES.WORKFLOW_FAILED,
          {
            reason: 'human_rejection',
          }
        );

        return {
          requestId: item.id,
          status: 'rejected',
        };

      } catch (error) {
        addAuditLog(
          'System',
          'Rejection processing failed',
          'failed',
          error.message
        );

        updateWorkflow({
          message:
            'Unable to process workflow rejection.',
        });

        throw error;

      } finally {
        state.busy = false;

        updateWorkflow({});
      }
    });
  };

  const reset = async () => {
    return runExclusive(async () => {
      if (state.busy) {
        throw new Error(
          'Cannot reset while a workflow is running.'
        );
      }

      state = createInitialState();

      persistState();

      const snapshot =
        getSnapshot();

      emit(
        EVENT_TYPES.SYSTEM_RESET,
        snapshot,
        null
      );

      return snapshot;
    });
  };

  const startHeartbeat = (
    interval = 15000
  ) => {
    if (heartbeatTimer !== null) {
      return;
    }

    heartbeatTimer = setInterval(
      () => {
        emit(
          EVENT_TYPES.HEARTBEAT,
          {
            status: 'alive',
            isDemo: true,
          },
          null
        );
      },
      interval
    );
  };

  const stopHeartbeat = () => {
    if (heartbeatTimer !== null) {
      clearInterval(
        heartbeatTimer
      );

      heartbeatTimer = null;
    }
  };

  const dispose = () => {
    stopHeartbeat();

    unsubscribeSharedStore();

    sharedStore.dispose();
  };

  return {
    subscribe: eventBus.subscribe,
    getSnapshot,
    submitRequest,
    approveRequest,
    forwardRequest,
    rejectRequest,
    reset,
    startHeartbeat,
    stopHeartbeat,
    dispose,
  };
}

export const demoBackend =
  createDemoBackend();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    demoBackend.dispose();
  });
}