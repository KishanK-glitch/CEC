
import { useMemo, useState, useEffect, useRef } from 'react';

import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
  BackgroundVariant,
} from '@xyflow/react';

import '@xyflow/react/dist/style.css';

import {
  BrainCircuit,
  Network,
  ShieldCheck,
  UserCheck,
  Database,
  Workflow,
  CheckCircle2,
  Circle,
  Clock,
  XCircle,
  Loader2,
  RotateCcw,
  ArrowDown,
  ArrowRight,
  LayoutGrid,
} from 'lucide-react';

const AGENTS = [
  {
    id: 'planner',
    title: 'AI Planner',
    description: 'Generate structured workflow plan',
    icon: BrainCircuit,
    step: '01',
  },
  {
    id: 'validator',
    title: 'DAG Validator',
    description: 'Validate task dependencies',
    icon: Network,
    step: '02',
  },
  {
    id: 'policy',
    title: 'Policy Engine',
    description: 'Verify institutional regulations',
    icon: ShieldCheck,
    step: '03',
  },
  {
    id: 'approval',
    title: 'Human Approval',
    description: 'Await authorized reviewer',
    icon: UserCheck,
    step: '04',
  },
  {
    id: 'executor',
    title: 'Execution Engine',
    description: 'Execute approved transactions',
    icon: Database,
    step: '05',
  },
];

const STATUS_CONFIG = {
  idle: {
    label: 'Idle',
    icon: Circle,
    text: 'text-muted',
    background: 'bg-subtle',
    border: 'border-line',
    color: 'rgb(var(--muted))',
  },

  running: {
    label: 'Processing',
    icon: Loader2,
    text: 'text-foreground',
    background: 'bg-subtle',
    border: 'border-muted',
    color: 'rgb(var(--foreground))',
  },

  completed: {
    label: 'Completed',
    icon: CheckCircle2,
    text: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/30',
    color: 'rgb(var(--success))',
  },

  pending: {
    label: 'Awaiting approval',
    icon: Clock,
    text: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/30',
    color: 'rgb(var(--warning))',
  },

  failed: {
    label: 'Failed',
    icon: XCircle,
    text: 'text-danger',
    background: 'bg-danger/10',
    border: 'border-danger/30',
    color: 'rgb(var(--danger))',
  },
};

function AgentNode({ data }) {
  const AgentIcon = data.icon;

  const status =
    STATUS_CONFIG[data.status] ||
    STATUS_CONFIG.idle;

  const StatusIcon = status.icon;
  const horizontal = data.horizontal;

  const handleStyle = {
    width: 7,
    height: 7,
    background: 'rgb(var(--muted))',
    border: '2px solid rgb(var(--surface))',
  };

  return (
    <div
      className={`
        relative rounded-xl border
        bg-surface text-foreground
        shadow-panel transition-colors
        duration-200
        ${status.border}
        ${horizontal ? 'w-[210px]' : 'w-[310px]'}
      `}
    >
      {data.id !== 'planner' && (
        <Handle
          type="target"
          position={
            horizontal
              ? Position.Left
              : Position.Top
          }
          id="input"
          isConnectable={false}
          style={handleStyle}
        />
      )}

      {data.id === 'planner' && (
        <Handle
          type="target"
          position={
            horizontal
              ? Position.Top
              : Position.Left
          }
          id="replan-target"
          isConnectable={false}
          style={handleStyle}
        />
      )}

      <div
        className={
          horizontal
            ? 'p-4'
            : 'flex items-center gap-3 p-3'
        }
      >
        <div
          className={`
            flex h-10 w-10 shrink-0
            items-center justify-center
            rounded-lg border border-line
            ${status.background}
            ${status.text}
          `}
        >
          <AgentIcon
            size={20}
            strokeWidth={1.7}
          />
        </div>

        {horizontal && (
          <span className="absolute right-4 top-4 font-mono text-[11px] text-muted">
            {data.step}
          </span>
        )}

        <div
          className={`
            min-w-0 flex-1
            ${horizontal ? 'mt-3' : ''}
          `}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold tracking-tight">
              {data.title}
            </h3>

            {!horizontal && (
              <span className="font-mono text-[10px] text-muted">
                {data.step}
              </span>
            )}
          </div>

          <p
            className={`
              mt-1 text-[11px]
              leading-relaxed text-muted
              ${horizontal ? 'min-h-[34px]' : ''}
            `}
          >
            {data.description}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-line px-3 py-2.5">
        <div
          className={`
            inline-flex items-center gap-2
            text-xs font-medium
            ${status.text}
          `}
        >
          <StatusIcon
            size={14}
            strokeWidth={1.8}
            className={
              data.status === 'running'
                ? 'animate-spin'
                : ''
            }
          />

          {status.label}
        </div>

        <span
          className="h-2 w-2 rounded-full"
          style={{
            backgroundColor: status.color,
          }}
        />
      </div>

      {data.id !== 'executor' && (
        <Handle
          type="source"
          position={
            horizontal
              ? Position.Right
              : Position.Bottom
          }
          id="output"
          isConnectable={false}
          style={handleStyle}
        />
      )}

      {data.id === 'policy' && (
        <Handle
          type="source"
          position={
            horizontal
              ? Position.Top
              : Position.Left
          }
          id="replan-source"
          isConnectable={false}
          style={handleStyle}
        />
      )}
    </div>
  );
}

const nodeTypes = {
  agent: AgentNode,
};

function StatusLegend() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
      {Object.entries(STATUS_CONFIG).map(
        ([key, status]) => {
          const Icon = status.icon;

          return (
            <div
              key={key}
              className="flex items-center gap-1.5"
            >
              <Icon
                size={13}
                strokeWidth={1.8}
                className={status.text}
              />

              <span className="text-[11px] text-muted">
                {status.label}
              </span>
            </div>
          );
        }
      )}
    </div>
  );
}

export default function AgentGraph({
  nodeStatuses = {},
  isReplanning = false,
  layout = 'vertical',
}) {
  const containerRef = useRef(null);

  const [containerWidth, setContainerWidth] =
    useState(0);

  const [selectedLayout, setSelectedLayout] =
    useState(layout);

  useEffect(() => {
    setSelectedLayout(layout);
  }, [layout]);

  useEffect(() => {
    const element = containerRef.current;

    if (!element) return;

    const observer = new ResizeObserver(
      (entries) => {
        setContainerWidth(
          entries[0].contentRect.width
        );
      }
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  const horizontal =
    selectedLayout === 'horizontal' &&
    containerWidth >= 850;

  const completedCount = AGENTS.filter(
    (agent) =>
      nodeStatuses[agent.id] === 'completed'
  ).length;

  const failedCount = AGENTS.filter(
    (agent) =>
      nodeStatuses[agent.id] === 'failed'
  ).length;

  const runningCount = AGENTS.filter(
    (agent) =>
      nodeStatuses[agent.id] === 'running'
  ).length;

  const pendingCount = AGENTS.filter(
    (agent) =>
      nodeStatuses[agent.id] === 'pending'
  ).length;

  const progress =
    (completedCount / AGENTS.length) * 100;

  const nodes = useMemo(
    () =>
      AGENTS.map((agent, index) => ({
        id: agent.id,
        type: 'agent',

        position: horizontal
          ? {
              x: index * 255,
              y: 100,
            }
          : {
              x: 100,
              y: index * 132,
            },

        data: {
          ...agent,
          horizontal,
          status:
            nodeStatuses[agent.id] || 'idle',
        },

        draggable: false,
        selectable: false,
        connectable: false,
      })),
    [nodeStatuses, horizontal]
  );

  const edges = useMemo(() => {
    const workflowEdges = AGENTS
      .slice(0, -1)
      .map((agent, index) => {
        const target = AGENTS[index + 1];

        const sourceStatus =
          nodeStatuses[agent.id] || 'idle';

        const targetStatus =
          nodeStatuses[target.id] || 'idle';

        const isActive =
          sourceStatus === 'completed' &&
          targetStatus === 'running';

        const isCompleted =
          sourceStatus === 'completed' &&
          targetStatus === 'completed';

        const isPending =
          sourceStatus === 'completed' &&
          targetStatus === 'pending';

        let color = 'rgb(var(--muted))';

        if (isCompleted) {
          color = 'rgb(var(--success))';
        } else if (isActive) {
          color = 'rgb(var(--foreground))';
        } else if (isPending) {
          color = 'rgb(var(--warning))';
        } else if (
          sourceStatus === 'completed' &&
          targetStatus === 'failed'
        ) {
          color = 'rgb(var(--danger))';
        }

        return {
          id: `${agent.id}-${target.id}`,
          source: agent.id,
          target: target.id,

          sourceHandle: 'output',
          targetHandle: 'input',

          type: 'smoothstep',
          animated: isActive,

          style: {
            stroke: color,
            strokeWidth:
              isActive || isCompleted
                ? 1.8
                : 1.3,
            opacity:
              sourceStatus === 'idle'
                ? 0.45
                : 1,
          },

          markerEnd: {
            type: MarkerType.ArrowClosed,
            color,
            width: 15,
            height: 15,
          },
        };
      });

    const replanColor = isReplanning
      ? 'rgb(var(--warning))'
      : 'rgb(var(--muted))';

    workflowEdges.push({
      id: 'policy-replan-planner',

      source: 'policy',
      target: 'planner',

      sourceHandle: 'replan-source',
      targetHandle: 'replan-target',

      type: 'smoothstep',

      pathOptions: {
        offset: 35,
        borderRadius: 12,
      },

      animated: isReplanning,

      label: isReplanning
        ? 'Automatic replanning'
        : 'Replan',

      labelStyle: {
        fill: replanColor,
        fontSize: 11,
        fontWeight: 500,
      },

      labelBgStyle: {
        fill: 'rgb(var(--surface))',
        fillOpacity: 1,
      },

      labelBgPadding: [6, 4],
      labelBgBorderRadius: 4,

      style: {
        stroke: replanColor,
        strokeWidth:
          isReplanning ? 2 : 1.3,
        strokeDasharray: '5 5',
        opacity: isReplanning ? 1 : 0.6,
      },

      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: replanColor,
        width: 15,
        height: 15,
      },
    });

    return workflowEdges;
  }, [nodeStatuses, isReplanning]);

  const workflowStatus = isReplanning
    ? {
        label: 'Replanning',
        color: 'text-warning',
        background: 'bg-warning/10',
        icon: RotateCcw,
      }
    : runningCount > 0
      ? {
          label: 'Processing',
          color: 'text-foreground',
          background: 'bg-subtle',
          icon: Loader2,
        }
      : failedCount > 0
        ? {
            label: 'Execution blocked',
            color: 'text-danger',
            background: 'bg-danger/10',
            icon: XCircle,
          }
        : pendingCount > 0
          ? {
              label: 'Awaiting approval',
              color: 'text-warning',
              background: 'bg-warning/10',
              icon: Clock,
            }
          : completedCount === AGENTS.length
            ? {
                label: 'Completed',
                color: 'text-success',
                background: 'bg-success/10',
                icon: CheckCircle2,
              }
            : {
                label: 'Standby',
                color: 'text-muted',
                background: 'bg-subtle',
                icon: Circle,
              };

  const WorkflowStatusIcon =
    workflowStatus.icon;

  const progressColor = isReplanning
    ? 'bg-warning'
    : failedCount > 0
      ? 'bg-danger'
      : completedCount === AGENTS.length
        ? 'bg-success'
        : pendingCount > 0
          ? 'bg-warning'
          : 'bg-primary';

  return (
    <section
      ref={containerRef}
      className="panel min-w-0 overflow-hidden"
    >
      <div className="border-b border-line p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle">
              <Workflow
                size={21}
                strokeWidth={1.7}
              />
            </div>

            <div>
              <h2 className="text-base font-semibold tracking-tight">
                Workflow execution
              </h2>

              <p className="mt-1 text-xs text-muted">
                Agent orchestration pipeline
              </p>
            </div>
          </div>

          <div
            className={`
              inline-flex items-center gap-1.5
              rounded-md px-2.5 py-1.5
              text-[11px] font-medium
              ${workflowStatus.color}
              ${workflowStatus.background}
            `}
          >
            <WorkflowStatusIcon
              size={13}
              className={
                isReplanning ||
                runningCount > 0
                  ? 'animate-spin'
                  : ''
              }
            />

            {workflowStatus.label}
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted">
              Execution progress
            </span>

            <span className="text-xs font-medium tabular-nums">
              {completedCount} of {AGENTS.length}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Workflow completion"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-1.5 overflow-hidden rounded-full bg-subtle"
          >
            <div
              className={`
                h-full rounded-full
                transition-all duration-300
                ${progressColor}
              `}
              style={{
                width: `${progress}%`,
              }}
            />
          </div>
        </div>
      </div>

      {isReplanning && (
        <div className="mx-5 mt-5 flex items-start gap-3 rounded-lg border border-warning/20 bg-warning/10 p-3">
          <RotateCcw
            size={17}
            className="mt-0.5 shrink-0 animate-spin text-warning"
          />

          <div>
            <p className="text-xs font-semibold text-warning">
              Automatic replanning in progress
            </p>

            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              The planner is generating an
              alternative workflow.
            </p>
          </div>
        </div>
      )}

      <div className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted">
            <LayoutGrid size={14} />

            {horizontal
              ? 'Horizontal workflow'
              : 'Vertical workflow'}
          </div>

          {containerWidth >= 850 && (
            <div className="flex items-center rounded-lg border border-line bg-background p-1">
              <button
                type="button"
                aria-pressed={
                  selectedLayout === 'horizontal'
                }
                onClick={() =>
                  setSelectedLayout('horizontal')
                }
                className={`
                  flex items-center gap-1.5
                  rounded-md px-3 py-1.5
                  text-xs transition-colors
                  ${
                    horizontal
                      ? 'bg-subtle font-medium text-foreground'
                      : 'text-muted hover:text-foreground'
                  }
                `}
              >
                <ArrowRight size={13} />
                Horizontal
              </button>

              <button
                type="button"
                aria-pressed={
                  selectedLayout === 'vertical'
                }
                onClick={() =>
                  setSelectedLayout('vertical')
                }
                className={`
                  flex items-center gap-1.5
                  rounded-md px-3 py-1.5
                  text-xs transition-colors
                  ${
                    !horizontal
                      ? 'bg-subtle font-medium text-foreground'
                      : 'text-muted hover:text-foreground'
                  }
                `}
              >
                <ArrowDown size={13} />
                Vertical
              </button>
            </div>
          )}
        </div>

        <div className="relative overflow-hidden rounded-lg border border-line bg-background">
          <div
            className={
              horizontal
                ? 'h-[380px] w-full'
                : 'h-[640px] w-full sm:h-[700px]'
            }
          >
            <ReactFlow
              key={
                horizontal
                  ? 'horizontal-flow'
                  : 'vertical-flow'
              }
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              fitView
              fitViewOptions={{
                padding: horizontal ? 0.18 : 0.12,
                maxZoom: 1.05,
              }}
              minZoom={0.25}
              maxZoom={1.8}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              edgesReconnectable={false}
              panOnDrag
              zoomOnScroll={false}
              zoomOnPinch
              zoomOnDoubleClick={false}
              preventScrolling={false}
              proOptions={{
                hideAttribution: false,
              }}
              style={{
                background:
                  'rgb(var(--background))',
              }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={20}
                size={1}
                color="rgb(var(--line))"
              />

              <Controls
                position="bottom-right"
                showInteractive={false}
              />
            </ReactFlow>
          </div>
        </div>
      </div>

      <div className="border-t border-line px-4 py-4">
        <StatusLegend />
      </div>

      <div className="grid grid-cols-3 divide-x divide-line border-t border-line sm:grid-cols-5">
        {[
          {
            label: 'Total agents',
            value: AGENTS.length,
            color: 'text-foreground',
          },
          {
            label: 'Completed',
            value: completedCount,
            color: 'text-success',
          },
          {
            label: 'Processing',
            value: runningCount,
            color: 'text-foreground',
          },
          {
            label: 'Pending',
            value: pendingCount,
            color: 'text-warning',
          },
          {
            label: 'Failed',
            value: failedCount,
            color: 'text-danger',
          },
        ].map((item) => (
          <div
            key={item.label}
            className="p-4 text-center"
          >
            <p
              className={`
                text-lg font-semibold
                tabular-nums ${item.color}
              `}
            >
              {item.value}
            </p>

            <p className="mt-1 text-[11px] text-muted">
              {item.label}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
