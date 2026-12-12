"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { useSession } from "../../../app/auth/components/SessionProvider";
import type { TileResponse, UserJob } from "../../../lib/api-client";
import {
  abortJob,
  getJob,
  getJobResultFile,
  getJobTiles,
} from "../../../lib/api-client";

import { mdiFileDocument, mdiFolderOutline } from "@mdi/js";

import Icon from "@mdi/react";
import Link from "next/link";
import DownloadModal from "../../../components/Job/DownloadModal";
import getStatusTag from "../../../components/Job/getStatusTag";
import { DurationCounter } from "./DurationCounter";

interface JobDetailsProps {
  id: number;
  initialJob: UserJob | null;
  initialResultImageUrl: string | null;
  initialRenderedAt: number;
}

// TODO: Split this page into smaller reusable components (deferred cleanup)
const JobDetails = ({
  id,
  initialJob,
  initialResultImageUrl,
  initialRenderedAt,
}: JobDetailsProps) => {
  const { client, publicClient, userId } = useSession();

  // Keep the first browser render identical to SSR, then use local formatting.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const locale = mounted ? undefined : "en-US";
  const formatDate = (date: string) =>
    new Date(date).toLocaleString(
      locale,
      mounted ? undefined : { timeZone: "UTC" },
    );

  const [job, setJob] = useState<UserJob | null>(initialJob);
  const [loading, setLoading] = useState(!initialJob);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [showAbortConfirm, setShowAbortConfirm] = useState(false);

  const [tiles, setTiles] = useState<TileResponse[]>([]);
  const [resultImageUrl, setResultImageUrl] = useState(initialResultImageUrl);

  const fetchResultImage = async (jobId: number) => {
    try {
      const result = await getJobResultFile({
        client: publicClient,
        path: { id: jobId, file: "image" },
        throwOnError: false,
      });

      if (result.data?.url) {
        setResultImageUrl(result.data.url);
      } else {
        setResultImageUrl(null);
      }
    } catch (err) {
      console.error("Failed to fetch result image:", err);
      setResultImageUrl(null);
    }
  };

  const fetchJob = async () => {
    try {
      const fetchedJob = await getJob({
        client: publicClient,
        path: { id },
      });

      const jobItem = fetchedJob.data; // TODO check type
      setJob(jobItem);

      if (jobItem.status === "completed") {
        await fetchResultImage(jobItem.id);
      } else {
        setResultImageUrl(null);
        await fetchTile();
      }
    } catch (err) {
      console.error("Failed to fetch job:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTile = async () => {
    try {
      const result = await getJobTiles({
        client: publicClient,
        path: { id },
      });

      if (result.data) {
        setTiles(result.data);
      }
    } catch (err) {
      console.error("Failed to fetch tiles:", err);
    }
  };

  useEffect(() => {
    void fetchJob();
  }, [client, id]);

  useEffect(() => {
    if (job && job.status !== "completed" && job.status !== "aborted") {
      const timeout = setTimeout(() => fetchJob(), 15_000);
      return () => clearTimeout(timeout);
    }
  }, [job]);

  const handleAbort = async () => {
    if (!job || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setActionError(null);

    try {
      const result = await abortJob({
        client,
        path: { id: job.id },
        throwOnError: false,
      });

      if (result.error) {
        const errorMessage =
          typeof result.error === "object" &&
          result.error !== null &&
          "message" in result.error &&
          typeof (result.error as { message?: unknown }).message === "string"
            ? (result.error as { message: string }).message
            : "Unable to abort the job.";
        setActionError(errorMessage);
        return;
      }

      await fetchJob();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to abort the job.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const openAbortConfirmation = () => {
    if (!job || isSubmitting) {
      return;
    }

    setShowAbortConfirm(true);
  };

  const canAbort =
    job?.status === "queued" ||
    job?.status === "running" ||
    job?.status === "draft";

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const previewImageUrl =
    job?.status === "completed"
      ? (resultImageUrl ?? job.thumbnailUrl)
      : (imageUrl ?? job?.thumbnailUrl);

  useLayoutEffect(() => {
    if (job?.status === "completed") {
      setImageUrl(null);
      return;
    }

    let cancelled = false;
    let blobUrl: string | null = null;
    async function render() {
      const seen = new Set<string>();
      const previewTiles = tiles.filter((tile) => {
        const key = `${tile.x},${tile.y},${tile.width},${tile.height}`;
        if (!tile.url || seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });

      const canvas = document.createElement("canvas");
      canvas.width = job?.width ?? 0;
      canvas.height = job?.height ?? 0;
      if (canvas.width === 0 || canvas.height === 0) {
        return;
      }
      const ctx = canvas.getContext("2d")!;

      await Promise.all(
        previewTiles.map(async (tile) => {
          if (!tile.url) {
            return;
          }

          const image = new Image();
          image.crossOrigin = "anonymous";
          image.src = tile.url;

          await new Promise<void>((resolve, reject) => {
            image.onload = () => resolve();
            image.onerror = () =>
              reject(new Error(`Failed to load tile: ${tile.url}`));
          });

          ctx.drawImage(image, tile.x, tile.y, tile.width, tile.height);
        }),
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Failed to create image blob"));
          }
        }, "image/png");
      });

      if (cancelled) {
        return;
      }

      blobUrl = URL.createObjectURL(blob);
      setImageUrl(blobUrl);
    }

    if (tiles) {
      render().catch(console.error);

      return () => {
        cancelled = true;

        if (blobUrl) {
          URL.revokeObjectURL(blobUrl);
        }
      };
    }
  }, [id, job?.status, job?.width, job?.height, tiles]);

  if (loading) {
    return (
      <div className="p-6">
        <h1 className="text-3xl font-bold mb-6">Job Details</h1>
        <p>Loading...</p>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="p-6">
        <h1 className="text-3xl font-bold mb-6">Job Details</h1>
        <p>Job not found.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-4 p-4 sm:space-y-6 sm:p-6">
      <div className="breadcrumbs text-sm">
        <ul>
          <li>
            <Link href="/">
              <Icon path={mdiFolderOutline} size={1} />
              Home
            </Link>
          </li>
          <li>
            <Link href="/jobs">
              <Icon path={mdiFolderOutline} size={1} />
              Jobs
            </Link>
          </li>
          <li>
            <Link href={`/jobs/${id}`}>
              <Icon path={mdiFileDocument} size={1} />
              Job {job.id}
            </Link>
          </li>
        </ul>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        <div className="w-full lg:basis-1/3 lg:min-w-[280px]">
          <div className="card min-w-0 bg-gray-800 text-white shadow-lg">
            <div className="card-body space-y-4">
              <h2 className="card-title text-2xl mb-0">ID: {job.id}</h2>
              <span>
                {job.createdBy.avatarUrl && (
                  <img
                    style={{
                      borderRadius: "50%",
                      height: "1em",
                      display: "inline",
                      marginRight: 8,
                    }}
                    src={job.createdBy.avatarUrl}
                    alt={`Avatar of ${job.createdBy.displayName}`}
                  />
                )}
                {job.createdBy.displayName}
              </span>
              <span className="font-mono">{getStatusTag(job)}</span>

              <div className="divider"></div>

              <div className="space-y-2">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span className="font-semibold">Progress:</span>
                  <span className="font-mono text-sm">
                    {(job.progress * 100).toLocaleString(locale, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                    %
                  </span>
                </div>
                <progress
                  className="progress progress-primary w-full"
                  value={job.progress}
                  max={1}
                  aria-label={`Job progress ${(job.progress * 100).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`}
                ></progress>
              </div>

              <div className="divider"></div>

              <div className="space-y-2">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <span className="font-semibold">Render Time:</span>
                  <span className="font-mono text-sm">
                    {job.status !== "aborted" && job.startedAt ? (
                      <DurationCounter
                        initialNow={initialRenderedAt}
                        startDate={job.startedAt}
                        endDate={job.finishedAt}
                      />
                    ) : (
                      "n/a"
                    )}
                  </span>
                </div>
                {job.status === "running" && (
                  <>
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <span className="font-semibold">Samples per second:</span>
                      <span className="font-mono text-sm">
                        {job.samplesPerSecond.toLocaleString(locale)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <span className="font-semibold">
                        Nodes currently rendering this job:
                      </span>
                      <span className="font-mono text-sm">
                        {job.runningTasksCount.toLocaleString(locale)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <span className="font-semibold">Created at:</span>
                  <span className="font-mono text-sm">
                    {job.startedAt ? formatDate(job.startedAt) : "n/a"}
                  </span>
                </div>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <span className="font-semibold">Started at:</span>
                  <span className="font-mono text-sm">
                    {job.startedAt ? formatDate(job.startedAt) : "n/a"}
                  </span>
                </div>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <span className="font-semibold">Finished at:</span>
                  <span className="font-mono text-sm">
                    {job.finishedAt ? formatDate(job.finishedAt) : "n/a"}
                  </span>
                </div>
              </div>

              <div className="divider"></div>

              <div className="space-y-3">
                <h3 className="font-semibold">Scene Description</h3>
                <div className="bg-gray-700 p-3 rounded space-y-2 text-sm">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <span>SPP Goal:</span>
                    <span className="font-mono">{job.spp}</span>
                  </div>
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <span>Resolution:</span>
                    <span className="font-mono">
                      {job.width}&times;{job.height}
                    </span>
                  </div>
                  {/*<div className="flex justify-between">
                    <span>Ray Depth:</span>
                    <span className="font-mono">CURRENTLY NOT IMPLEMENTED</span>
                  </div>*/}
                </div>
              </div>

              <div className="divider"></div>
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
                {job.createdBy.id === userId && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    {canAbort ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline btn-warning w-full min-h-11 sm:w-fit"
                        onClick={openAbortConfirmation}
                        disabled={isSubmitting}
                      >
                        {isSubmitting ? "Working..." : "Abort Job"}
                      </button>
                    ) : (
                      <div
                        className="tooltip w-full sm:w-fit"
                        data-tip="Only queued or running jobs can be aborted."
                      >
                        <button
                          type="button"
                          className="btn btn-sm btn-disabled btn-outline btn-warning w-full min-h-11 sm:w-fit"
                          disabled
                        >
                          Abort Job
                        </button>
                      </div>
                    )}

                    {/*<button
                    type="button"
                    className="btn btn-sm btn-outline btn-error w-full min-h-11 sm:w-fit"
                    onClick={handleDelete}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Working..." : "Delete Job"}
                  </button>
                  */}
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-sm btn-outline btn-info w-full min-h-11 sm:w-fit"
                  onClick={() => setIsDownloadModalOpen(true)}
                >
                  Download
                </button>
              </div>
              {actionError && (
                <p className="text-sm text-error">{actionError}</p>
              )}
            </div>
          </div>
          {showAbortConfirm && (
            <div className="modal modal-open">
              <div className="modal-box bg-gray-800 text-white">
                <h3 className="text-lg font-bold">Are you sure?</h3>
                <p className="py-4">
                  This will abort the current job. There is no way to undo this
                  action.
                </p>
                <div className="modal-action">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setShowAbortConfirm(false)}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-error"
                    onClick={async () => {
                      setShowAbortConfirm(false);
                      await handleAbort();
                    }}
                    disabled={isSubmitting}
                  >
                    Abort Job
                  </button>
                </div>
              </div>
            </div>
          )}
          {job.expiresAt && (
            <div className="mt-3 px-3 py-2 text-sm text-gray-400">
              This job will be deleted after{" "}
              <time dateTime={job.expiresAt}>{formatDate(job.expiresAt)}</time>.
              Remember to download the results before that date.
            </div>
          )}
        </div>

        <div className="w-full lg:basis-2/3">
          <div className="aspect-video overflow-hidden rounded-md bg-gray-900 flex items-center justify-center p-2">
            {previewImageUrl ? (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  overflow: "hidden",
                }}
              >
                <img
                  src={previewImageUrl}
                  width={job.width}
                  height={job.height}
                  alt={`Render preview for job ${id}`}
                  style={{
                    maxWidth: "100%",
                    maxHeight: "100%",
                    width: job.width,
                    height: job.height,
                    objectFit: "contain",
                  }}
                  onError={(event) => {
                    const target = event.currentTarget as HTMLImageElement;
                    target.style.display = "none";
                  }}
                />
              </div>
            ) : (
              <div className="text-center text-gray-500">
                <p className="text-lg">Render Preview</p>
                <p className="text-sm">
                  {job.status === "completed"
                    ? "Result image is not available yet."
                    : "Waiting for tiles from render nodes…"}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <DownloadModal
        isOpen={isDownloadModalOpen}
        onClose={() => setIsDownloadModalOpen(false)}
        job={job}
      />
    </div>
  );
};

export default JobDetails;
