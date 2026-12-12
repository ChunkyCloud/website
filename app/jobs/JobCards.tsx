"use client";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import { useSession } from "../../app/auth/components/SessionProvider";
import type { UserJobItem } from "../../lib/api-client";
import { getJobs } from "../../lib/api-client";
import { publicApiClient } from "../../lib/publicApiClient";

import getStatusTag from "../../components/Job/getStatusTag";
import type { JobStatus } from "../../lib/api-client";
import LoadingCards from "./LoadingCards";
import styles from "./JobCards.module.css";
import {
  ComputerDesktopIcon,
  Square3Stack3DIcon,
  UserCircleIcon,
} from "@heroicons/react/24/outline";

type JobCardsProps = {
  status?: JobStatus[];
  sort?: "createdAt" | "startedAt" | "finishedAt";
  order?: "asc" | "desc";
  createdBy?: number;
  visibility?: "all" | "public" | "private";
  page?: number;
  limit?: number;
  onPaginationInfo?: (totalPages: number) => void;
  onEmptyState?: (empty: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
};

const JobCards = ({
  status = [],
  sort = "createdAt",
  order = "desc",
  createdBy,
  visibility = "all",
  page = 1,
  limit = 100,
  onPaginationInfo,
  onEmptyState,
  onLoadingChange,
}: JobCardsProps) => {
  const { publicClient, userId, isLoggedIn } = useSession();

  const [jobs, setJobs] = useState<UserJobItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [showLoadingFallback, setShowLoadingFallback] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    const timeoutId = setTimeout(() => {
      setShowLoadingFallback(true);
    }, 220);
    ac.signal.addEventListener("abort", () => {
      window.clearTimeout(timeoutId);
    });

    const fetchJobs = async () => {
      try {
        setLoading(true);
        onLoadingChange?.(true);
        setErrorMsg("");

        const fetchPage = (sourcePage: number, sourceLimit: number) => getJobs({
          client: visibility === "public" ? publicApiClient : publicClient,
          query: {
            status: status.includes("running")
              ? [...status, "merge_pending", "merge_running"]
              : status,
            sort,
            order,
            page: sourcePage,
            limit: sourceLimit,
            createdBy: visibility === "private" && Number.isSafeInteger(Number(userId))
              ? Number(userId)
              : createdBy,
          },
          signal: ac.signal,
        });
        let items: UserJobItem[];
        let totalCount: number;
        if (visibility === "private") {
          // The API has no visibility query. Filter all owner pages before
          // paginating so public jobs cannot skew the private page counts.
          const privateJobs: UserJobItem[] = [];
          let sourcePage = 1;
          let scanned = 0;
          let sourceTotal = isLoggedIn ? Infinity : 0;
          while (scanned < sourceTotal) {
            const result = await fetchPage(sourcePage, 100);
            ac.signal.throwIfAborted();
            sourceTotal = result.data.extra.totalCount;
            if (result.data.data.length === 0) break;
            scanned += result.data.data.length;
            privateJobs.push(...result.data.data.filter((job) => job.visibility === "private"));
            sourcePage += 1;
          }
          totalCount = privateJobs.length;
          items = limit > 0
            ? privateJobs.slice((page - 1) * limit, page * limit)
            : privateJobs;
        } else {
          const result = await fetchPage(page, limit);
          ac.signal.throwIfAborted();
          items = result.data.data;
          totalCount = result.data.extra.totalCount;
        }
        const totalPages =
          limit > 0 ? Math.max(1, Math.ceil(totalCount / limit)) : 1;

        setJobs(items);
        onPaginationInfo?.(totalPages);
        onEmptyState?.(items.length === 0);
      } catch (err) {
        if (!ac.signal.aborted) {
          console.error(err);
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!ac.signal.aborted) {
          window.clearTimeout(timeoutId);
          setShowLoadingFallback(false);
          setLoading(false);
          onLoadingChange?.(false);
        }
      }
    };

    fetchJobs();

    return () => {
      ac.abort();
    };
  }, [
    publicClient,
    status,
    sort,
    order,
    page,
    limit,
    onPaginationInfo,
    createdBy,
    visibility,
    userId,
    isLoggedIn,
    onEmptyState,
    onLoadingChange,
  ]);

  const isInitialLoading = loading && jobs.length === 0;

  if (isInitialLoading) {
    return showLoadingFallback ? <LoadingCards /> : null;
  }

  if (errorMsg && jobs.length === 0) {
    return (
      <div className="flex w-full justify-start px-4 pt-4">
        <div className="badge badge-error badge-soft border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium tracking-wide text-red-100">
          {errorMsg}
        </div>
      </div>
    );
  }

  return (
    <>
      {jobs.map((job) => {
        const imageSrc = job.thumbnailUrl ?? "/images/blueprint.webp";

        return (
          <Link
            key={job.id}
            href={`/jobs/${job.id}`}
            className={`group block h-full min-w-0 rounded-box focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary ${styles.cardLink}`}
          >
            <article className={`card relative aspect-video min-h-48 w-full overflow-hidden bg-slate-900 text-white shadow-lg ${styles.jobCard}`}>
              <figure className="absolute inset-0">
                <img
                  src={imageSrc}
                  alt={`Preview of render #${job.id}`}
                  className={`h-full w-full object-cover ${styles.thumbnail}`}
                  onError={(event) => {
                    const target = event.currentTarget;
                    if (!target.src.endsWith("/images/blueprint.webp")) {
                      target.src = "/images/blueprint.webp";
                    }
                  }}
                />
              </figure>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-linear-to-b from-slate-950/20 via-slate-950/5 via-35% to-slate-950"
              />
              <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
                {getStatusTag(
                  job,
                  false,
                  `rounded-full text-xs font-medium capitalize ${styles.glassBadge} ${styles.statusBadge}`,
                )}
                <span
                  className={`badge rounded-full border-0 text-xs font-medium text-white/90 ${styles.glassBadge}`}
                  title={
                    job.startedAt
                      ? `Started ${new Date(job.startedAt).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}`
                      : "Not started"
                  }
                >
                  ID: {job.id}
                </span>
              </div>
              <div className="card-body relative mt-auto min-w-0 flex-none gap-2 bg-linear-to-t from-slate-900/95 to-transparent px-4 pb-3 pt-8">
                <h2 className="card-title truncate text-base font-semibold leading-5">
                  Render #{job.id}
                </h2>
                <div className="flex min-w-0 items-center gap-3 text-xs leading-5 text-white/90">
                  <div
                    className="flex min-w-0 flex-1 items-center gap-1.5"
                    title={job.createdBy.displayName}
                  >
                    <div className="avatar shrink-0">
                      {job.createdBy.avatarUrl ? (
                        <div className="h-4 w-4 rounded-full">
                          <img src={job.createdBy.avatarUrl} alt="" />
                        </div>
                      ) : (
                        <UserCircleIcon
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <span className="truncate">
                      {job.createdBy.displayName}
                    </span>
                  </div>
                  <span
                    className="flex shrink-0 items-center gap-1"
                    title="Samples per pixel"
                  >
                    <Square3Stack3DIcon
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                    <span>{job.spp.toLocaleString()} SPP</span>
                  </span>
                  <span
                    className="flex shrink-0 items-center gap-1"
                    aria-label={`Resolution ${job.width} by ${job.height}`}
                  >
                    <ComputerDesktopIcon
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                    <span>
                      {job.width.toLocaleString()}×{job.height.toLocaleString()}
                    </span>
                  </span>
                </div>
                {(job.status === "running" || job.status === "queued") && (
                  <div className="flex items-center gap-2">
                    <progress
                      className="progress progress-primary h-1 min-w-0 flex-1"
                      value={job.progress}
                      max={1}
                      aria-label="Rendering progress"
                    />
                    <span className="text-xs leading-4 tabular-nums text-white/90">
                      {(job.progress * 100).toFixed(0)}%
                    </span>
                  </div>
                )}
              </div>
            </article>
          </Link>
        );
      })}
    </>
  );
};

export default JobCards;
