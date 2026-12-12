"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import JobCards from "./JobCards";
import LoadingCards from "./LoadingCards";
import type { JobStatus } from "../../lib/api-client";
import { useSession } from "../auth/components/SessionProvider";
import {
  ArrowsUpDownIcon,
  CheckIcon,
  PlayIcon,
  ClockIcon,
  DocumentTextIcon,
  XMarkIcon,
  GlobeAltIcon,
  LockClosedIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import styles from "./JobFilters.module.css";
import SegmentedSelector from "../../components/SegmentedSelector";

const statusFilters = [
  { value: "completed", label: "Completed", icon: CheckIcon },
  { value: "running", label: "Running", icon: PlayIcon },
  { value: "queued", label: "Queued", icon: ClockIcon },
  { value: "draft", label: "Draft", icon: DocumentTextIcon },
  { value: "aborted", label: "Aborted", icon: XMarkIcon },
] as const;
const statusOptions: JobStatus[] = statusFilters.map(({ value }) => value);
type VisibilityFilter = "all" | "public" | "private";

type SortOption = "createdAt" | "startedAt" | "finishedAt";
type OrderOption = "asc" | "desc";

export default function JobsPage() {
  const session = useSession();
  const { isLoggedIn } = session;
  const [selectedStatus, setSelectedStatus] =
    useState<JobStatus[]>(statusOptions);
  const [selectedSort, setSelectedSort] = useState<SortOption>("createdAt");
  const [selectedOrder, setSelectedOrder] = useState<OrderOption>("desc");
  const [visibility, setVisibility] = useState<VisibilityFilter>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const pageLimit = 25;
  const [totalPages, setTotalPages] = useState(1);
  const [jobsAreEmpty, setJobsAreEmpty] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!isLoggedIn) {
      setVisibility((current) => (current === "private" ? "all" : current));
    }
  }, [isLoggedIn]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedStatus, selectedSort, selectedOrder, visibility, pageLimit]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const allStatuses = selectedStatus.length === statusOptions.length;
  const toggleStatus = (status: JobStatus) => {
    setSelectedStatus((current) => {
      if (current.length === statusOptions.length) return [status];
      const next = current.includes(status)
        ? current.filter((value) => value !== status)
        : [...current, status];
      return next.length ? next : statusOptions;
    });
  };

  const visiblePages = [
    ...new Set([1, currentPage - 1, currentPage, currentPage + 1, totalPages]),
  ]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);
  const paginationItems: Array<number | string> = [];
  visiblePages.forEach((page, index) => {
    const previousPage = visiblePages[index - 1];
    if (previousPage != null && page - previousPage === 2) {
      paginationItems.push(previousPage + 1);
    } else if (previousPage != null && page - previousPage > 2) {
      paginationItems.push(`gap-${previousPage}`);
    }
    paginationItems.push(page);
  });

  return (
    <div className="relative isolate flex-1 bg-slate-950">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[min(100%,64rem)] bg-cover bg-center"
        style={{
          backgroundImage: "url(/images/boscawinks-Give_that_back.webp)",
        }}
      >
        <div
          className="absolute inset-0 backdrop-blur-sm"
          style={{
            backgroundImage: [
              "linear-gradient(to bottom, rgba(2,6,23,0.05), var(--color-slate-950))",
              "linear-gradient(135deg, rgba(15,23,42,0.92), rgba(23,37,84,0.65) 50%, rgba(30,58,138,0.45))",
            ].join(", "),
          }}
        />
      </div>
      <div className="absolute bottom-2 left-2 z-10 text-white/90">
        <Link href="https://www.planetminecraft.com/member/boscawinks/">
          &ldquo;Give that back&rdquo; by boscawinks
        </Link>
      </div>
      <div className="relative z-10 mx-auto w-full max-w-full px-4 sm:px-6 lg:px-8">
        <header className="pt-6">
          <h1 className="mb-6 text-2xl font-bold tracking-tight text-base-content sm:text-3xl">
            Jobs
          </h1>

          <div
            className="flex flex-wrap items-center gap-3"
            aria-label="Job filters"
          >
            <label
              className={`relative flex h-11 items-center gap-2 rounded-box px-3 ${styles.filterGroup}`}
            >
              <ArrowsUpDownIcon
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <select
                aria-label="Sort jobs"
                className="select select-ghost select-sm h-full w-auto appearance-none border-0 bg-none pl-0 pr-6 text-sm focus:outline-none"
                value={`${selectedSort}:${selectedOrder}`}
                onChange={(event) => {
                  const [sort, order] = event.target.value.split(":");
                  setSelectedSort(sort as SortOption);
                  setSelectedOrder(order as OrderOption);
                }}
              >
                <option value="createdAt:desc">Sort: Newest</option>
                <option value="createdAt:asc">Sort: Oldest</option>
                <option value="startedAt:desc">Sort: Recently started</option>
                <option value="startedAt:asc">Sort: Earliest started</option>
                <option value="finishedAt:desc">Sort: Recently finished</option>
                <option value="finishedAt:asc">Sort: Earliest finished</option>
              </select>
              <ChevronDownIcon
                className="pointer-events-none absolute right-3 h-3.5 w-3.5"
                aria-hidden="true"
              />
            </label>

            <div
              className="hidden h-8 w-px bg-white/15 xl:block"
              aria-hidden="true"
            />

            <SegmentedSelector<JobStatus | "all">
              label="Job status"
              value={allStatuses ? "all" : selectedStatus}
              options={[
                { value: "all", label: "All" },
                ...statusFilters.map(({ value, label, icon: Icon }) => ({
                  value,
                  label,
                  icon: <Icon className="h-4 w-4" aria-hidden="true" />,
                })),
              ]}
              onChange={(status) => {
                if (status === "all") setSelectedStatus(statusOptions);
                else toggleStatus(status);
              }}
            />

            <div
              className="hidden h-8 w-px bg-white/15 xl:block"
              aria-hidden="true"
            />
            <SegmentedSelector<VisibilityFilter>
              label="Job visibility"
              value={visibility}
              onChange={setVisibility}
              options={[
                { value: "all", label: "All" },
                {
                  value: "public",
                  label: "Public",
                  icon: <GlobeAltIcon className="h-4 w-4" aria-hidden="true" />,
                },
                {
                  value: "private",
                  label: "Private",
                  icon: <LockClosedIcon className="h-4 w-4" aria-hidden="true" />,
                  disabled: !isLoggedIn,
                  title: !isLoggedIn ? "Sign in to see your private jobs" : undefined,
                },
              ]}
            />
            <div className="flex h-11 w-8 shrink-0 items-center justify-center">
              {isLoading && (
                <span
                  className="loading loading-spinner loading-md text-violet-300"
                  role="status"
                  aria-label="Loading jobs"
                />
              )}
            </div>
          </div>
        </header>

        <section className="pt-6 pb-12">
          {jobsAreEmpty && (
            <div className="flex w-full justify-center px-4 pb-8">
              <div className="mx-auto max-w-xl rounded-2xl border border-base-300/80 bg-base-100/90 p-8 text-center shadow-xl backdrop-blur-sm">
                <h2 className="text-xl font-semibold text-base-content">
                  No matching jobs
                </h2>
                <p className="mt-3 text-base-content/80">
                  Try changing your filters or create a new render job.
                </p>
                <div className="mt-6 flex justify-center gap-3">
                  <Link
                    href="/new"
                    prefetch={false}
                    className="btn btn-primary btn-sm"
                  >
                    Create a Job
                  </Link>
                  <Link href="/" className="btn btn-ghost btn-sm">
                    Back Home
                  </Link>
                </div>
              </div>
            </div>
          )}

          <div
            className={`relative ${jobsAreEmpty ? "hidden" : "grid"} grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4`}
          >
            <Suspense fallback={<LoadingCards />}>
              <JobCards
                status={selectedStatus}
                sort={selectedSort}
                order={selectedOrder}
                visibility={visibility}
                page={currentPage}
                limit={pageLimit}
                onPaginationInfo={setTotalPages}
                onEmptyState={setJobsAreEmpty}
                onLoadingChange={setIsLoading}
              />
            </Suspense>
          </div>
          {totalPages > 1 && !jobsAreEmpty && (
            <nav
              aria-label="Jobs pagination"
              className="mt-6 flex justify-center"
            >
              <div className="join shadow-sm">
                <button
                  type="button"
                  className="btn btn-sm join-item min-w-8 px-2"
                  aria-label="Previous page"
                  disabled={currentPage === 1}
                  onClick={() =>
                    setCurrentPage((page) => Math.max(1, page - 1))
                  }
                >
                  &lt;
                </button>
                {paginationItems.map((item) =>
                  typeof item === "number" ? (
                    <button
                      key={item}
                      type="button"
                      className={`btn btn-sm join-item min-w-8 px-2 ${item === currentPage ? "btn-primary" : ""}`}
                      aria-label={`Page ${item}`}
                      aria-current={item === currentPage ? "page" : undefined}
                      onClick={() => setCurrentPage(item)}
                    >
                      {item}
                    </button>
                  ) : (
                    <span
                      key={item}
                      className="btn btn-sm join-item min-w-8 px-2 cursor-default"
                      aria-hidden="true"
                    >
                      …
                    </span>
                  ),
                )}
                <button
                  type="button"
                  className="btn btn-sm join-item min-w-8 px-2"
                  aria-label="Next page"
                  disabled={currentPage === totalPages}
                  onClick={() =>
                    setCurrentPage((page) => Math.min(totalPages, page + 1))
                  }
                >
                  &gt;
                </button>
              </div>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
