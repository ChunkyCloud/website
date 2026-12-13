"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "../auth/components/SessionProvider";
import {
  getCurrentUser,
  getCurrentUserNodes,
  getCurrentUserTransactions,
} from "../../lib/api-client";
import { createNode, resetNodeToken } from "../../lib/api-client";
import type { UserNodeResponse } from "../../lib/api-client";
import NodeDialog from "./NodeDialog";
import Step from "../../components/Stats/step";

import Icon from "@mdi/react";
import {
  mdiAccountCash,
  mdiFileDocument,
  mdiFileUndoOutline,
  mdiGift,
  mdiServerNetwork,
} from "@mdi/js";

type UserSession = {
  displayName: string;
  credits?: string;
};

type Transaction = {
  id: number;
  amount: string;
  type: string;
  note?: string | null;
  createdAt?: string;
  job?: { id: number } | null;
  task?: { id: number } | null;
};

// TODO: Split this page into smaller reusable components (deferred cleanup)
const AccountPage = () => {
  const { isLoggedIn, logout, client } = useSession();
  const [session, setSession] = useState<UserSession | null>(null);
  const [nodes, setNodes] = useState<UserNodeResponse[]>([]);
  const [nodeDialog, setNodeDialog] = useState<{
    title: string;
    token?: string;
  } | null>(null);
  const [savingNode, setSavingNode] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [transactionsPage, setTransactionsPage] = useState(1);
  const [transactionsLimit] = useState(100);
  const [transactionsTotal, setTransactionsTotal] = useState<number | null>(
    null,
  );
  const [expandedTypes, setExpandedTypes] = useState<Record<string, boolean>>(
    {},
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const activeNodes =
    nodes?.filter((node) => node.status === "online").length ?? 0;
  const totalSamplesPerSecond = Math.round(
    nodes?.reduce((total, node) => total + (node.currentSps ?? 0), 0) ?? 0,
  );

  const loadNodeTokens = useCallback(
    async (signal?: AbortSignal) => {
      setErrorMessage(null);

      try {
        const res = await getCurrentUserNodes({
          client,
          signal,
          throwOnError: true,
        });
        if (signal?.aborted) return;
        if (!Array.isArray(res.data)) {
          throw new Error("Invalid nodes response: expected an array");
        }
        setNodes(res.data);
      } catch (error) {
        if (signal?.aborted) return;
        console.error("Failed to load node tokens", error);
        setErrorMessage("Failed to load node tokens.");
      }
    },
    [client],
  );

  const loadTransactions = useCallback(
    async (signal?: AbortSignal, page = 1, append = false) => {
      setLoadingTransactions(true);
      setErrorMessage(null);

      try {
        const res = await getCurrentUserTransactions({
          client,
          signal,
          query: {
            page,
            limit: transactionsLimit,
            sort: "createdAt",
            order: "desc",
          },
        });

        const raw = res as any;
        // Debug log to inspect response shape in the browser console
        // eslint-disable-next-line no-console
        console.debug("getCurrentUserTransactions raw:", raw);

        let data: any[] = [];
        let extra: any = {};

        // Possible shapes:
        // 1) raw is the body: { data: [...], extra: {...} }
        // 2) raw is already the array of transactions
        // 3) sdk wraps again: raw.data = { data: [...], extra }
        if (raw == null) {
          data = [];
        } else if (Array.isArray(raw)) {
          data = raw;
        } else if (Array.isArray(raw.data)) {
          data = raw.data;
          extra = raw.extra ?? {};
        } else if (raw.data && Array.isArray(raw.data.data)) {
          data = raw.data.data;
          extra = raw.data.extra ?? {};
        } else {
          // Fallback: try to coerce single item into array
          const candidate = raw?.data ?? raw;
          if (Array.isArray(candidate)) data = candidate;
          else if (candidate == null) data = [];
          else data = [candidate];
        }

        if (append) {
          setTransactions((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const filtered = (data as Transaction[]).filter(
              (d) => !existingIds.has(d.id),
            );
            return [...prev, ...filtered];
          });
          setTransactionsPage(page);
          setTransactionsTotal(
            (prev) =>
              extra?.totalCount ??
              (prev != null
                ? prev + (data as Transaction[]).length
                : (data as Transaction[]).length),
          );
        } else {
          setTransactions(data as Transaction[]);
          setTransactionsPage(page);
          setTransactionsTotal(
            extra?.totalCount ?? (Array.isArray(data) ? data.length : null),
          );
        }
        // Debug parsed data
        // eslint-disable-next-line no-console
        console.debug(
          "parsed transactions count:",
          Array.isArray(data) ? data.length : 0,
          data?.slice?.(0, 5),
        );
      } catch (error) {
        if (signal?.aborted) return;
        console.error("Failed to load transactions", error);
        setErrorMessage("Failed to load transactions.");
      } finally {
        setLoadingTransactions(false);
      }
    },
    [client, transactionsLimit],
  );

  const toggleType = (groupId: string) => {
    setExpandedTypes((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const formatAmount = (amountStr: string) => {
    try {
      // Convert work units to credits: 100000 work units = 1 credit
      const n = Number(amountStr) || 0;
      const credits = n / 100000;
      const sign = credits < 0 ? "-" : "";
      const abs = Math.abs(credits);
      return `${sign}${new Intl.NumberFormat(undefined, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(abs)}`;
    } catch {
      return amountStr;
    }
  };

  const TransactionTypeIcon = ({ type }: { type: string }) => {
    switch (type) {
      case "job_fee":
        return <Icon path={mdiFileDocument} size={1} />;
      case "job_refund":
        return <Icon path={mdiFileUndoOutline} size={1} />;
      case "render_reward":
        return <Icon path={mdiServerNetwork} size={1} />;
      case "weekly_grant":
        return <Icon path={mdiGift} size={1} />;
      case "admin_adjustment":
        return <Icon path={mdiAccountCash} size={1} />;
    }
  };

  const transactionGroups = (() => {
    const groups: Array<{ id: string; type: string; items: Transaction[] }> =
      [];
    let currentType: string | null = null;
    let currentItems: Transaction[] = [];

    const flushCurrent = () => {
      if (!currentType || currentItems.length === 0) return;
      groups.push({
        id: `${currentType}-${groups.length}`,
        type: currentType,
        items: currentItems,
      });
      currentType = null;
      currentItems = [];
    };

    for (const transaction of transactions) {
      const nextType = transaction.type ?? "unknown";
      const isRenderReward = nextType === "render_reward";

      if (isRenderReward) {
        if (currentType === "render_reward") {
          currentItems.push(transaction);
          continue;
        }

        flushCurrent();
        currentType = "render_reward";
        currentItems = [transaction];
        continue;
      }

      flushCurrent();
      groups.push({
        id: `${nextType}-${groups.length}`,
        type: nextType,
        items: [transaction],
      });
    }

    flushCurrent();
    return groups;
  })();

  useEffect(() => {
    const ac = new AbortController();

    if (!isLoggedIn) {
      return () => ac.abort();
    }

    getCurrentUser({ client, signal: ac.signal })
      .then((user) =>
        setSession({
          displayName: user.data.displayName,
          credits: user.data.credits,
        }),
      )
      .catch((error) => {
        if (ac.signal.aborted) return;
        console.error("Failed to get user", error);
        setErrorMessage("Failed to load user information.");
      });

    loadNodeTokens(ac.signal);
    loadTransactions(ac.signal, 1);

    return () => ac.abort();
  }, [client, isLoggedIn, loadNodeTokens, loadTransactions]);

  const handleTokenReset = useCallback(
    async (node: UserNodeResponse) => {
      if (
        !window.confirm(
          `Reset the token for “${node.name || `Node ${node.id}`}”? The current token will stop working. You’ll need to update your render node with the new token.`,
        )
      )
        return;

      setSavingNode(true);
      setErrorMessage(null);
      try {
        const res = await resetNodeToken({ client, path: { id: node.id } });
        if (!res.data.token) throw new Error("No token returned from response");
        setNodeDialog({ title: "Token reset", token: res.data.token });
      } catch (error) {
        console.error("Failed to reset node token", error);
        setErrorMessage("Failed to reset node token.");
      } finally {
        setSavingNode(false);
      }
    },
    [client],
  );

  const handleCreateNodeToken = async (nodeName: string) => {
    const name = nodeName.trim();
    if (!name) {
      return;
    }

    setSavingNode(true);
    try {
      const res = await createNode({ client, body: { name } });
      const data = res.data;

      if (data?.id && data.token) {
        setNodes((prevTokens) => [
          ...prevTokens,
          {
            id: data.id,
            name,
            status: "offline",
            version: null,
            updateRequired: false,
            currentSps: null,
          },
        ]);
        setNodeDialog({ title: "Node created", token: data.token });
      } else {
        throw new Error("No node or token returned from create node response");
      }
    } catch (error) {
      console.error("Failed to create node", error);
      throw new Error("Failed to create node.");
    } finally {
      setSavingNode(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (error) {
      console.error("Logout failed", error);
      setErrorMessage("Logout failed.");
    }
  };

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-base-200 text-white px-4 py-24">
        <div className="mx-auto max-w-xl rounded-2xl border border-base-300/80 bg-base-100/90 p-8 text-center shadow-xl">
          <h1 className="text-3xl font-bold">Account</h1>
          <p className="mt-4 text-gray-400">
            You need to sign in to manage your render node tokens.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/auth/init"
              prefetch={false}
              className="btn btn-primary"
            >
              Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-base-200 text-white px-4 py-12">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-col gap-4 rounded-3xl border border-base-300/80 bg-base-100/90 p-8 shadow-xl">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-4xl font-bold">Account</h1>
              <p className="mt-2 text-sm text-gray-400">
                Manage your render node tokens and credit history.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleLogout}
              >
                Logout
              </button>
            </div>
          </div>

          <div className="mb-6 grid gap-4 sm:grid-cols-[1fr_2fr]">
            <div className="stats stats-vertical min-w-0 self-start rounded-2xl border border-base-300/80 bg-base-200 shadow">
              <Step
                Title="Current Credits"
                value={
                  session?.credits != null ? formatAmount(session.credits) : "—"
                }
              />
              <Step Title="Active render nodes" value={activeNodes} />
              <Step
                Title="Total samples per second"
                value={totalSamplesPerSecond}
              />
            </div>

            <div className="rounded-2xl border border-base-300/80 bg-base-100/90 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Transaction History</h2>
                <p className="text-sm text-gray-400">Most recent</p>
              </div>

              {loadingTransactions ? (
                <div className="p-6 text-center">Loading transactions…</div>
              ) : transactions.length === 0 ? (
                <div className="p-6 text-center text-gray-400">
                  No transactions yet.
                </div>
              ) : (
                <>
                  <div className="mt-4 space-y-3 max-h-[42vh] overflow-auto pr-2">
                    {transactionGroups.map((group) => {
                      const { id, type, items } = group;
                      const expanded = !!expandedTypes[id];
                      const total = items.reduce(
                        (s, it) => s + Number(it.amount || 0),
                        0,
                      );

                      return (
                        <div
                          key={id}
                          className="rounded-lg border border-base-300/60 bg-base-200 p-3"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="flex h-8 w-8 items-center justify-center text-base-content">
                                <TransactionTypeIcon type={type} />
                              </div>
                              <div>
                                <p className="font-medium">{type}</p>
                                <p className="text-sm text-gray-400">
                                  {items.length} transaction
                                  {items.length !== 1 ? "s" : ""}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-4">
                              <div
                                className={`font-semibold ${total < 0 ? "text-red-400" : "text-green-400"}`}
                              >
                                {formatAmount(String(total))}
                              </div>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => toggleType(id)}
                              >
                                {expanded ? "Hide" : "Show"}
                              </button>
                            </div>
                          </div>

                          {expanded ? (
                            <div className="mt-3 space-y-2">
                              {items.map((t) => (
                                <div
                                  key={t.id}
                                  className="flex items-start justify-between gap-4 bg-base-100 p-3 rounded-lg"
                                >
                                  <div>
                                    <p className="font-medium">
                                      {t.note ?? t.type}
                                    </p>
                                    <p className="text-sm text-gray-400">
                                      {t.job?.id
                                        ? `Job ${t.job.id}`
                                        : t.task?.id
                                          ? `Task ${t.task.id}`
                                          : null}
                                    </p>
                                  </div>
                                  <div className="text-right">
                                    <p
                                      className={`font-semibold ${t.amount && t.amount.startsWith("-") ? "text-red-400" : "text-green-400"}`}
                                    >
                                      {formatAmount(t.amount)}
                                    </p>
                                    <p className="text-sm text-gray-400">
                                      {t.createdAt
                                        ? new Date(t.createdAt).toLocaleString()
                                        : ""}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {(transactionsTotal == null ||
                    transactions.length < transactionsTotal) && (
                    <div className="mt-3 text-center">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          loadTransactions(
                            undefined,
                            transactionsPage + 1,
                            true,
                          )
                        }
                        disabled={loadingTransactions}
                      >
                        {loadingTransactions ? "Loading…" : "Load more history"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="mb-6 flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-white">Render Nodes</h2>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setNodeDialog({ title: "Create node" });
              }}
              disabled={savingNode}
            >
              Create node
            </button>
          </div>

          {errorMessage ? (
            <div className="alert alert-error mb-6">
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-3xl border border-base-300/80 bg-base-100/90">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Status</th>
                  <th className="text-right">Samples per second</th>
                  <th>Version</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {!nodes ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center">
                      Loading nodes…
                    </td>
                  </tr>
                ) : nodes.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center whitespace-normal"
                    >
                      <div className="mx-auto flex max-w-md flex-col items-center">
                        <div className="mb-4 rounded-2xl bg-primary/10 p-4 text-primary">
                          <Icon
                            path={mdiServerNetwork}
                            size={1.5}
                            aria-hidden="true"
                          />
                        </div>
                        <h3 className="text-xl font-semibold text-white">
                          Put your spare computing power to work
                        </h3>
                        <p className="mt-3 text-sm leading-relaxed text-gray-400">
                          Help the community render Minecraft worlds and earn
                          credits for your own renders. Create your first node,
                          then connect it using the setup guide.
                        </p>
                        <div className="mt-6 flex flex-wrap justify-center gap-3">
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={savingNode}
                            onClick={() =>
                              setNodeDialog({ title: "Create node" })
                            }
                          >
                            Create your first node
                          </button>
                          <a
                            href="https://github.com/ChunkyCloud/render-node#getting-started"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost"
                          >
                            Render node setup guide
                          </a>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  nodes.map((token) => {
                    const isRendering =
                      token.currentSps != null && token.currentSps > 0;
                    const status = isRendering
                      ? "Rendering"
                      : token.status === "online"
                        ? "Online"
                        : "Offline";

                    return (
                      <tr key={token.id}>
                        <th>{token.id}</th>
                        <td>{token.name || `Node ${token.id}`}</td>
                        <td>
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span
                              aria-hidden="true"
                              className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                                isRendering
                                  ? "bg-sky-400 motion-safe:animate-pulse"
                                  : token.status === "online"
                                    ? "bg-emerald-400"
                                    : "bg-gray-400"
                              }`}
                            />
                            <span>{status}</span>
                          </div>
                        </td>
                        <td className="text-right tabular-nums">
                          {token.currentSps != null
                            ? new Intl.NumberFormat(undefined, {
                                maximumFractionDigits: 0,
                              }).format(token.currentSps)
                            : "—"}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-2">
                            {token.version}
                            {token.updateRequired &&
                              token.status === "online" && (
                                <span className="badge badge-outline badge-warning">
                                  Update required
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => handleTokenReset(token)}
                            disabled={savingNode}
                          >
                            Reset token
                          </button>
                          {/*<button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() =>
                            setNodeTokens((prev) =>
                              prev.filter((item) => item.id !== token.id),
                            )
                          }
                        >
                          Delete
                        </button>*/}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {nodeDialog && (
        <NodeDialog
          title={nodeDialog.title}
          token={nodeDialog.token}
          saving={savingNode}
          onCreate={handleCreateNodeToken}
          onClose={() => setNodeDialog(null)}
        />
      )}
    </div>
  );
};

export default AccountPage;
