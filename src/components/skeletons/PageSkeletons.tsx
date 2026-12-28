'use client';

import type { ReactNode } from 'react';
import Skeleton, { SkeletonTheme } from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';

function WorkspaceSkeletonTheme({ children }: { children: ReactNode }) {
  return (
    <SkeletonTheme
      baseColor="var(--t-surface-low, var(--bg-subtle))"
      highlightColor="var(--t-surface-high, var(--border-subtle))"
      borderRadius={10}
      duration={1.35}
    >
      <div aria-busy="true" aria-label="Loading workspace content">
        {children}
      </div>
    </SkeletonTheme>
  );
}

export function DashboardSkeleton() {
  return (
    <WorkspaceSkeletonTheme>
      <div className="space-y-6">
        {/* Hero + 4 KPI Strip */}
        <section className="flex flex-col gap-6 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-8">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
            <div className="flex flex-1 flex-col gap-3">
              <Skeleton width={170} height={26} borderRadius={8} />
              <Skeleton width={280} height={38} />
              <Skeleton width="72%" height={18} />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Skeleton width={116} height={40} borderRadius={12} />
              <Skeleton width={138} height={40} borderRadius={12} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5"
              >
                <Skeleton width={115} height={14} />
                <Skeleton width={84} height={28} />
                <Skeleton width={130} height={12} />
              </div>
            ))}
          </div>
        </section>

        {/* Updates + Weekly Capacity */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <Skeleton width={150} height={22} />
              <Skeleton width={80} height={16} />
            </div>
            <div className="space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-4 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-3.5"
                >
                  <div className="flex-1 space-y-2">
                    <Skeleton width="62%" height={16} />
                    <Skeleton width="40%" height={12} />
                  </div>
                  <Skeleton width={68} height={22} borderRadius={999} />
                </div>
              ))}
            </div>
          </section>

          <section className="flex flex-col justify-between rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 lg:col-span-5">
            <div className="space-y-3">
              <Skeleton width={155} height={22} />
              <Skeleton width="85%" height={15} />
              <div className="pt-2">
                <Skeleton width="100%" height={12} borderRadius={999} />
              </div>
            </div>
            <div className="mt-6 space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] px-4 py-3"
                >
                  <Skeleton width="55%" height={15} />
                  <Skeleton width={52} height={20} borderRadius={6} />
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Tasks & Active Projects */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {[0, 1].map((col) => (
            <section
              key={col}
              className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6"
            >
              <div className="mb-4 flex items-center justify-between">
                <Skeleton width={160} height={22} />
                <Skeleton width={90} height={28} borderRadius={8} />
              </div>
              <div className="space-y-3">
                {[0, 1, 2].map((row) => (
                  <div
                    key={row}
                    className="rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4"
                  >
                    <Skeleton width="68%" height={17} />
                    <div className="mt-2 flex items-center justify-between">
                      <Skeleton width={110} height={13} />
                      <Skeleton width={76} height={22} borderRadius={999} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </WorkspaceSkeletonTheme>
  );
}

export function ProjectsSkeleton() {
  return (
    <WorkspaceSkeletonTheme>
      <div className="space-y-5">
        <section className="flex flex-col gap-5 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-8">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex-1 space-y-2.5">
              <Skeleton width={190} height={34} />
              <Skeleton width="60%" height={16} />
            </div>
            <Skeleton width={132} height={40} borderRadius={12} />
          </div>

          <div className="flex flex-col justify-between gap-3 border-t border-[var(--t-hairline)] pt-5 md:flex-row md:items-center">
            <div className="flex flex-wrap gap-2">
              {[105, 138, 122, 96].map((w, idx) => (
                <Skeleton key={idx} width={w} height={34} borderRadius={10} />
              ))}
            </div>
            <Skeleton width={260} height={40} borderRadius={12} />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((card) => (
            <div
              key={card}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton width={120} height={22} borderRadius={999} />
                  <Skeleton width={64} height={20} borderRadius={6} />
                </div>
                <Skeleton width="82%" height={22} />
                <Skeleton width="48%" height={14} />
                <Skeleton count={2} height={13} />
              </div>

              <div className="flex items-center justify-between border-t border-[var(--t-hairline)] pt-4">
                <Skeleton width={110} height={14} />
                <Skeleton width={88} height={30} borderRadius={10} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceSkeletonTheme>
  );
}

export function ProjectRoomSkeleton() {
  return (
    <WorkspaceSkeletonTheme>
      <div className="space-y-4">
        <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)]">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex-1 space-y-2.5">
              <Skeleton width={96} height={16} />
              <div className="flex flex-wrap items-center gap-3">
                <Skeleton width={290} height={34} />
                <Skeleton width={112} height={24} borderRadius={999} />
              </div>
              <Skeleton width={320} height={15} />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Skeleton width={138} height={40} borderRadius={12} />
              <Skeleton width={156} height={40} borderRadius={12} />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--t-hairline)] pt-4">
            <Skeleton width={128} height={36} borderRadius={10} />
            <Skeleton width={128} height={36} borderRadius={10} />
            <Skeleton width={156} height={36} borderRadius={10} />
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6">
          <div className="space-y-4">
            <div className="flex justify-end">
              <div className="w-full max-w-lg rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4">
                <Skeleton count={2} height={15} />
              </div>
            </div>
            <div className="w-full max-w-2xl rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5">
              <Skeleton width={140} height={18} />
              <div className="mt-3">
                <Skeleton count={3} height={15} />
              </div>
            </div>
            <div className="pt-4">
              <Skeleton width="100%" height={56} borderRadius={16} />
            </div>
          </div>
        </section>
      </div>
    </WorkspaceSkeletonTheme>
  );
}

export function TasksSkeleton() {
  return (
    <WorkspaceSkeletonTheme>
      <div className="space-y-5">
        <section className="flex flex-col gap-6 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)] md:p-8">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex-1 space-y-2.5">
              <Skeleton width={260} height={34} />
              <Skeleton width="65%" height={16} />
            </div>
            <Skeleton width={118} height={40} borderRadius={12} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-5"
              >
                <Skeleton width={110} height={14} />
                <Skeleton width={92} height={28} />
              </div>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((col) => (
            <section
              key={col}
              className="space-y-3 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-5"
            >
              <div className="flex items-center justify-between">
                <Skeleton width={140} height={20} />
                <Skeleton width={28} height={22} borderRadius={999} />
              </div>
              {[0, 1].map((card) => (
                <div
                  key={card}
                  className="space-y-2.5 rounded-xl border border-[var(--t-hairline)] bg-[var(--t-surface-low)] p-4"
                >
                  <Skeleton width="78%" height={16} />
                  <Skeleton width="46%" height={13} />
                  <div className="flex items-center justify-between pt-1">
                    <Skeleton width={64} height={20} borderRadius={6} />
                    <Skeleton width={52} height={14} />
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </WorkspaceSkeletonTheme>
  );
}

export function ClarificationPortalSkeleton() {
  return (
    <SkeletonTheme
      baseColor="var(--bg-subtle)"
      highlightColor="var(--border-subtle)"
      borderRadius={12}
      duration={1.35}
    >
      <div
        className="min-h-screen p-3 sm:p-5 lg:p-6"
        aria-busy="true"
        aria-label="Loading clarification questions"
      >
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="bento-card flex items-center justify-between rounded-[24px] px-5 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <Skeleton width={36} height={36} borderRadius={12} />
              <div className="space-y-1">
                <Skeleton width={104} height={16} />
                <Skeleton width={128} height={11} />
              </div>
            </div>
            <Skeleton width={120} height={30} borderRadius={999} />
          </div>

          <div className="bento-card space-y-3 rounded-[28px] p-6 sm:p-8">
            <Skeleton width={140} height={20} borderRadius={999} />
            <Skeleton width="72%" height={30} />
            <Skeleton count={2} height={15} />
          </div>

          {[0, 1, 2].map((q) => (
            <div
              key={q}
              className="bento-card space-y-3 rounded-[26px] p-6"
            >
              <Skeleton width={96} height={14} />
              <Skeleton width="84%" height={20} />
              <Skeleton width="100%" height={84} borderRadius={14} />
            </div>
          ))}
        </div>
      </div>
    </SkeletonTheme>
  );
}

export function SecurityKeysListSkeleton() {
  return (
    <SkeletonTheme
      baseColor="var(--bg-subtle)"
      highlightColor="var(--border-subtle)"
      borderRadius={10}
      duration={1.35}
    >
      <div className="space-y-2.5" aria-busy="true" aria-label="Loading signing keys">
        {[0, 1].map((row) => (
          <div
            key={row}
            className="bg-subtle/45 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] p-4"
          >
            <div className="flex flex-1 items-center gap-3">
              <Skeleton width={36} height={36} borderRadius={12} />
              <div className="flex-1 space-y-1.5">
                <Skeleton width={180} height={15} />
                <Skeleton width={230} height={12} />
              </div>
            </div>
            <Skeleton width={76} height={30} borderRadius={10} />
          </div>
        ))}
      </div>
    </SkeletonTheme>
  );
}

export function PlansSkeleton() {
  return (
    <WorkspaceSkeletonTheme>
      <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <section className="rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 shadow-[var(--t-shadow-card)]">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-2.5">
              <Skeleton width={130} height={18} />
              <Skeleton width={260} height={32} />
              <Skeleton width={320} height={16} />
            </div>
            <Skeleton width={160} height={42} borderRadius={12} />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between gap-6 rounded-2xl border border-[var(--t-hairline)] bg-[var(--t-surface-card)] p-6 sm:p-8"
            >
              <div className="space-y-4">
                <Skeleton width={110} height={24} />
                <Skeleton width={100} height={40} />
                <Skeleton width="90%" height={16} />
                <div className="space-y-2.5 pt-2">
                  <Skeleton width="85%" height={15} />
                  <Skeleton width="80%" height={15} />
                  <Skeleton width="75%" height={15} />
                  <Skeleton width="82%" height={15} />
                </div>
              </div>
              <Skeleton width="100%" height={44} borderRadius={12} />
            </div>
          ))}
        </div>
      </div>
    </WorkspaceSkeletonTheme>
  );
}
