"use client";

import { ArrowLeft, Check, Mail, MailOpen, Phone, RefreshCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { Button } from "@/components/ui/button";
import { AdminFilterSelect } from "@/features/admin/components/admin-filter-select";
import { AdminNewSmsButton } from "@/features/admin/components/admin-new-sms-dialog";
import { AdminSmsHistory } from "@/features/admin/components/admin-sms-history";
import {
  useCloseMissingDetail,
  useMobileDetailRoute,
} from "@/features/admin/hooks/use-mobile-detail-route";
import { useUnreadMessageCount } from "@/features/admin/hooks/use-unread-message-count";
import { cn } from "@/lib/utils";
import { getClientDb, getClientFunctions, isFirebaseConfigured } from "@/lib/firebase";
import {
  WEBSITE_IDS,
  WEBSITES,
  getWebsiteLabel,
  isWebsiteId,
  type WebsiteId,
} from "@/features/websites/websites";

const MESSAGES_PAGE_SIZE = 100;

type MessageWebsiteFilter = "all" | WebsiteId;

interface MessageRecord {
  id: string;
  websiteId?: string;
  name: string;
  email: string | null;
  phone: string | null;
  subject: string;
  body: string;
  read: boolean;
  resolved: boolean;
  sourcePage: string | null;
  createdAt?: { toDate?: () => Date } | null;
}

const messageWebsiteFilters: { value: MessageWebsiteFilter; label: string }[] = [
  { value: "all", label: "All websites" },
  ...WEBSITE_IDS.map((id) => ({ value: id as MessageWebsiteFilter, label: WEBSITES[id].label })),
];

function toMessageRecord(document: QueryDocumentSnapshot): MessageRecord {
  const data = document.data() as Omit<MessageRecord, "id">;

  return { ...data, id: document.id };
}

function formatMessageTime(message: MessageRecord) {
  const date = message.createdAt?.toDate?.();

  if (!date) {
    // A message written moments ago has no resolved server timestamp yet.
    return "Just now";
  }

  return date.toLocaleString("en-AU", {
    timeZone: "Australia/Sydney",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Website badge for an enquiry.
 *
 * Unlike bookings there is no legacy backfill problem here: the messages
 * collection was created already carrying the tag, so anything untagged is
 * genuinely unexpected and is labelled as such rather than guessed at.
 */
function MessageWebsiteBadge({ websiteId }: { websiteId?: string }) {
  const tone = isWebsiteId(websiteId)
    ? websiteId === "airport_taxi"
      ? "border-teal-200 bg-teal-50 text-teal-800"
      : websiteId === "silver_cab"
      ? "border-sky-200 bg-sky-50 text-sky-800"
      : "border-slate-200 bg-slate-50 text-slate-700"
    : "border-amber-200 bg-amber-50 text-amber-800";

  return (
    <span className={cn("shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold", tone)}>
      {getWebsiteLabel(websiteId)}
    </span>
  );
}

export function AdminMessages() {
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [websiteFilter, setWebsiteFilter] = useState<MessageWebsiteFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Derived: the list is loading until results for the selected scope arrive.
  const [loadedFilter, setLoadedFilter] = useState<MessageWebsiteFilter | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const messageDetail = useMobileDetailRoute("message");

  // Scoping the query rather than filtering in memory keeps a low-volume website
  // visible even when the other one fills the page window.
  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    const messagesQuery = query(
      collection(getClientDb(), "messages"),
      ...(websiteFilter === "all" ? [] : [where("websiteId", "==", websiteFilter)]),
      orderBy("createdAt", "desc"),
      limit(MESSAGES_PAGE_SIZE),
    );

    return onSnapshot(
      messagesQuery,
      (snapshot) => {
        setLoadedFilter(websiteFilter);
        setError(null);
        setMessages(snapshot.docs.map(toMessageRecord));
      },
      (snapshotError) => {
        setLoadedFilter(websiteFilter);
        setError(snapshotError.message);
      },
    );
  }, [websiteFilter]);

  // Without Firebase the component renders a configuration notice instead.
  const isLoading = isFirebaseConfigured && loadedFilter !== websiteFilter;

  // Recounted when the list changes, which covers marking one read.
  const unreadCount = useUnreadMessageCount({ websiteFilter, refreshKey: messages });

  const loadedUnreadCount = useMemo(
    () => messages.filter((message) => !message.read).length,
    [messages],
  );
  const displayedUnreadCount = unreadCount ?? loadedUnreadCount;

  // The URL decides which enquiry is open on phones, so back steps through them.
  if (messageDetail.openId !== null && messageDetail.openId !== selectedId) {
    setSelectedId(messageDetail.openId);
  }

  const selectedMessage = useMemo(
    () => messages.find((message) => message.id === selectedId) ?? null,
    [messages, selectedId],
  );

  const isDetailOpen = messageDetail.openId !== null && selectedMessage?.id === messageDetail.openId;
  useCloseMissingDetail(
    messageDetail.openId !== null && !isDetailOpen && !isLoading,
    messageDetail.close,
  );

  async function updateMessageState(
    message: MessageRecord,
    updates: { read?: boolean; resolved?: boolean },
  ) {
    if (!isFirebaseConfigured || pendingId) {
      return;
    }

    setPendingId(message.id);
    setError(null);

    try {
      const callable = httpsCallable(getClientFunctions(), "updateMessageState");
      await callable({ messageId: message.id, ...updates });
      // The onSnapshot listener applies the new state. Nothing is written
      // locally, so the list can never show a change the backend rejected.
    } catch (updateError) {
      setError(
        updateError instanceof Error ? updateError.message : "Unable to update this message.",
      );
    } finally {
      setPendingId(null);
    }
  }

  function handleSelect(message: MessageRecord) {
    setSelectedId(message.id);
    messageDetail.open(message.id);

    if (!message.read) {
      void updateMessageState(message, { read: true });
    }
  }

  if (!isFirebaseConfigured) {
    return (
      <p className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Firebase is not configured, so the shared inbox cannot be loaded.
      </p>
    );
  }

  return (
    <section className="grid gap-5 lg:grid-cols-[380px_1fr]">
      {isDetailOpen && (
        <button
          type="button"
          onClick={messageDetail.close}
          className="inline-flex h-11 items-center gap-1.5 justify-self-start rounded-md px-2 text-sm font-bold text-navy transition-colors hover:bg-slate-200/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold lg:hidden"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          Messages
        </button>
      )}
      <div className={cn("min-h-[320px] rounded-md border border-slate-200 bg-white", isDetailOpen && "max-lg:hidden")}>
        <div className="border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-navy">Messages</h2>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 text-xs font-bold",
                  displayedUnreadCount > 0
                    ? "border-gold/40 bg-gold/15 text-navy"
                    : "border-slate-200 bg-slate-50 text-slate-500",
                )}
              >
                {displayedUnreadCount} unread
              </span>
              <AdminNewSmsButton />
            </div>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {isLoading ? "Loading enquiries..." : `${messages.length} enquiries`}
          </p>

          <div className="mt-3 grid">
            <AdminFilterSelect
              label="Filter by website"
              value={websiteFilter}
              options={messageWebsiteFilters}
              onChange={setWebsiteFilter}
            />
          </div>
        </div>

        <div className="p-3 lg:max-h-[calc(100svh-260px)] lg:overflow-y-auto">
          {messages.length === 0 ? (
            <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">
              {isLoading ? "Loading..." : "No enquiries yet."}
            </p>
          ) : (
            <ul className="space-y-2">
              {messages.map((message) => (
                <li key={message.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(message)}
                    className={cn(
                      "w-full rounded-md border p-3 text-left transition",
                      message.id === selectedId
                        ? "border-navy bg-navy/5"
                        : "border-slate-200 bg-white hover:border-navy/40",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {!message.read && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-gold"
                          aria-label="Unread"
                        />
                      )}
                      <p
                        className={cn(
                          "truncate text-navy",
                          message.read ? "font-semibold" : "font-bold",
                        )}
                      >
                        {message.name}
                      </p>
                      <MessageWebsiteBadge websiteId={message.websiteId} />
                      {message.resolved && (
                        <span className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          Resolved
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-sm text-slate-600">
                      {message.subject || message.body}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{formatMessageTime(message)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className={cn("min-h-[320px] rounded-md border border-slate-200 bg-white p-4", !isDetailOpen && "max-lg:hidden")}>
        {error && (
          <p className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-900">
            {error}
          </p>
        )}

        {!selectedMessage ? (
          <p className="text-sm text-slate-500">Select an enquiry to read it.</p>
        ) : (
          <article>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-navy">{selectedMessage.name}</h2>
                  <MessageWebsiteBadge websiteId={selectedMessage.websiteId} />
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  {formatMessageTime(selectedMessage)}
                  {selectedMessage.sourcePage ? ` · from ${selectedMessage.sourcePage}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pendingId === selectedMessage.id}
                  onClick={() =>
                    void updateMessageState(selectedMessage, { read: !selectedMessage.read })
                  }
                >
                  {selectedMessage.read ? (
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <MailOpen className="h-4 w-4" aria-hidden="true" />
                  )}
                  {selectedMessage.read ? "Mark unread" : "Mark read"}
                </Button>
                <Button
                  type="button"
                  variant={selectedMessage.resolved ? "outline" : "default"}
                  size="sm"
                  disabled={pendingId === selectedMessage.id}
                  onClick={() =>
                    void updateMessageState(selectedMessage, {
                      resolved: !selectedMessage.resolved,
                    })
                  }
                >
                  {selectedMessage.resolved ? (
                    <RefreshCcw className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  {selectedMessage.resolved ? "Reopen" : "Mark resolved"}
                </Button>
              </div>
            </div>

            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-slate-200 p-3">
                <dt className="text-xs font-bold uppercase text-slate-500">Email</dt>
                <dd className="mt-1 text-sm text-navy">
                  {selectedMessage.email ? (
                    <a className="underline" href={`mailto:${selectedMessage.email}`}>
                      {selectedMessage.email}
                    </a>
                  ) : (
                    "Not provided"
                  )}
                </dd>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <dt className="text-xs font-bold uppercase text-slate-500">Phone</dt>
                <dd className="mt-1 flex items-center gap-2 text-sm text-navy">
                  {selectedMessage.phone ? (
                    <>
                      <Phone className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      <a className="underline" href={`tel:${selectedMessage.phone}`}>
                        {selectedMessage.phone}
                      </a>
                    </>
                  ) : (
                    "Not provided"
                  )}
                </dd>
              </div>
            </dl>

            {selectedMessage.subject && (
              <h3 className="mt-5 font-bold text-navy">{selectedMessage.subject}</h3>
            )}
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {selectedMessage.body}
            </p>
          </article>
        )}
      </div>

      <AdminSmsHistory className={cn("lg:col-span-2", isDetailOpen && "max-lg:hidden")} />
    </section>
  );
}
