"use client";

import { useEffect, useRef, useState } from "react";
import type { UserNodeResponse } from "../../lib/api-client";

type NodeDialogProps = {
  title: string;
  token?: string;
  resetNode?: UserNodeResponse;
  saving: boolean;
  onCreate: (name: string) => Promise<void>;
  onReset: (node: UserNodeResponse) => Promise<void>;
  onClose: () => void;
};

export default function NodeDialog({
  title,
  token,
  resetNode,
  saving,
  onCreate,
  onReset,
  onClose,
}: NodeDialogProps) {
  const [name, setName] = useState("");
  const [startMethod, setStartMethod] = useState<"java" | "docker">("java");
  const [snackbar, setSnackbar] = useState<{
    message: string;
    success: boolean;
  } | null>(null);
  const snackbarTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (snackbarTimeoutRef.current) clearTimeout(snackbarTimeoutRef.current);
    };
  }, []);

  const showSnackbar = (message: string, success: boolean) => {
    if (snackbarTimeoutRef.current) clearTimeout(snackbarTimeoutRef.current);
    setSnackbar({ message, success });
    snackbarTimeoutRef.current = setTimeout(() => setSnackbar(null), 5000);
  };

  const startCommand =
    startMethod === "java"
      ? `java -jar rendernode.jar --api-key '${token}'`
      : `docker run --rm \\\n  -e API_KEY='${token}' \\\n  -v chunkycloud-render-node-data:/opt/cc-rendernode/data \\\n  ghcr.io/chunkycloud/render-node:latest`;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showSnackbar(`${label} copied to clipboard.`, true);
    } catch {
      showSnackbar("Could not copy. Select and copy the text manually.", false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="node-dialog-title"
      aria-describedby="node-dialog-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className="modal"
    >
      <div className="modal-box max-w-lg border border-base-300 bg-base-100 text-white">
        <h3 id="node-dialog-title" className="text-xl font-semibold">
          {title}
        </h3>
        {token ? (
          <>
            <p
              id="node-dialog-description"
              className="mt-3 text-sm text-gray-300"
            >
              Use this token to connect your render node. Save it now; you won’t
              be able to view it again after closing this dialog.
            </p>
            <label
              className="mt-5 block text-sm font-medium"
              htmlFor="node-token"
            >
              Node token
            </label>
            <input
              id="node-token"
              type="text"
              className="input mt-2 w-full font-mono"
              value={token}
              readOnly
              onFocus={(event) => event.target.select()}
            />
            <p className="mt-3 text-sm leading-relaxed text-gray-300">
              Ready to connect? Follow the{" "}
              <a
                className="link text-sky-300 hover:text-sky-200"
                href="https://github.com/ChunkyCloud/render-node#getting-started"
                target="_blank"
                rel="noopener noreferrer"
              >
                render node setup guide
              </a>{" "}
              for installation instructions, or use one of the commands below
              with your token already filled in.
            </p>
            <div className="mt-5">
              <div
                role="tablist"
                aria-label="Start your render node"
                className="tabs tabs-border"
              >
                {(["java", "docker"] as const).map((method) => (
                  <button
                    key={method}
                    id={`node-${method}-tab`}
                    type="button"
                    role="tab"
                    aria-selected={startMethod === method}
                    aria-controls="node-start-panel"
                    tabIndex={startMethod === method ? 0 : -1}
                    className={`tab ${startMethod === method ? "tab-active text-white" : "text-gray-300"}`}
                    onClick={() => setStartMethod(method)}
                    onKeyDown={(event) => {
                      if (
                        !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                          event.key,
                        )
                      )
                        return;
                      event.preventDefault();
                      const next =
                        event.key === "Home"
                          ? "java"
                          : event.key === "End"
                            ? "docker"
                            : method === "java"
                              ? "docker"
                              : "java";
                      setStartMethod(next);
                      document.getElementById(`node-${next}-tab`)?.focus();
                    }}
                  >
                    {method === "java" ? "Java" : "Docker"}
                  </button>
                ))}
              </div>
              <div
                id="node-start-panel"
                role="tabpanel"
                aria-labelledby={`node-${startMethod}-tab`}
                tabIndex={0}
                className="mt-3"
              >
                <p className="text-sm text-gray-300">
                  {startMethod === "java" ? (
                    <>
                      Install Java 17 or newer. Download the JAR from the{" "}
                      <a
                        className="link text-sky-300 hover:text-sky-200"
                        href="https://github.com/ChunkyCloud/render-node/releases/latest"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        latest release
                      </a>{" "}
                      and save it as <code>rendernode.jar</code>, then run:
                    </>
                  ) : (
                    "With Docker installed, run this command. The volume keeps downloaded data between runs."
                  )}
                </p>
                <pre className="mt-3 overflow-x-auto rounded-lg bg-base-200 p-3 text-xs">
                  <code>{startCommand}</code>
                </pre>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => copyText(startCommand, "Command")}
                  >
                    Copy command
                  </button>
                </div>
              </div>
              <div
                role="note"
                className="alert alert-info mt-3 border-sky-700 bg-sky-950 text-sm text-sky-100"
              >
                <span>
                  Remember to use a separate token for each render node. Nodes
                  sharing a token render the same tasks, and the duplicate work
                  is discarded.
                </span>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => copyText(token, "Token")}
              >
                Copy token
              </button>
            </div>
          </>
        ) : resetNode ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (saving) return;
              setSnackbar(null);
              try {
                await onReset(resetNode);
              } catch {
                showSnackbar(
                  "Failed to reset node token. Please try again.",
                  false,
                );
              }
            }}
          >
            <p
              id="node-dialog-description"
              className="mt-3 text-sm leading-relaxed text-gray-300"
            >
              Reset the token for{" "}
              <strong className="text-white">
                {resetNode.name || `Node ${resetNode.id}`}
              </strong>
              ? The current token will stop working. You will need to update
              your render node with the new token to reconnect it.
            </p>
            <div className="modal-action">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={saving}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? "Resetting…" : "Reset token"}
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (saving) return;
              try {
                await onCreate(name);
              } catch {
                showSnackbar("Failed to create node.", false);
              }
            }}
          >
            <p
              id="node-dialog-description"
              className="mt-3 text-sm text-gray-300"
            >
              Give your render node a name. Its connection token will be shown
              next.
            </p>
            <p className="mt-2 text-sm text-gray-300">
              New to running a node? The{" "}
              <a
                className="link text-sky-300 hover:text-sky-200"
                href="https://github.com/ChunkyCloud/render-node#getting-started"
                target="_blank"
                rel="noopener noreferrer"
              >
                render node setup guide
              </a>{" "}
              walks you through installation and connecting your node.
            </p>
            <label
              className="mt-5 block text-sm font-medium"
              htmlFor="node-name"
            >
              Node name
            </label>
            <input
              id="node-name"
              className="input mt-2 w-full"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="New node name"
              required
              disabled={saving}
            />
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || !name.trim()}
              >
                {saving ? "Creating…" : "Create node"}
              </button>
            </div>
          </form>
        )}
      </div>
      <button
        type="button"
        className="modal-backdrop bg-black/60"
        aria-label="Close node dialog"
        disabled={saving}
        onClick={onClose}
      >
        Close
      </button>
      <div className="toast toast-start z-10" role="status" aria-atomic="true">
        {snackbar && (
          <div
            className={`alert ${snackbar.success ? "alert-success" : "alert-error"}`}
          >
            <span>{snackbar.message}</span>
          </div>
        )}
      </div>
    </dialog>
  );
}
