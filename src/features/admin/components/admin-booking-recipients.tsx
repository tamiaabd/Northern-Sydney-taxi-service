"use client";

import {
  Mail,
  MessageSquareText,
  Pause,
  Pencil,
  Play,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getClientDb, getClientFunctions } from "@/lib/firebase";
import { WEBSITE_IDS, WEBSITES, isWebsiteId, type WebsiteId } from "@/features/websites/websites";
import type {
  BookingRecipient,
  BookingRecipientInput,
  BookingRecipientMutationResult,
  DeleteBookingRecipientPayload,
  UpdateBookingRecipientPayload,
} from "@/features/booking/types/booking";

const MAX_ACTIVE_RECIPIENTS = 25;

const emptyForm: BookingRecipientInput = {
  name: "",
  email: "",
  phone: "",
  channels: { email: true, sms: false },
  websiteIds: [...WEBSITE_IDS],
  active: true,
};

function asRecipient(id: string, value: Record<string, unknown>): BookingRecipient | null {
  const channels = value.channels as Record<string, unknown> | undefined;
  const websiteIds = Array.isArray(value.websiteIds)
    ? value.websiteIds.filter(isWebsiteId)
    : [];

  if (
    typeof value.name !== "string" ||
    typeof value.active !== "boolean" ||
    !channels ||
    typeof channels.email !== "boolean" ||
    typeof channels.sms !== "boolean" ||
    websiteIds.length === 0
  ) {
    return null;
  }

  return {
    id,
    name: value.name,
    email: typeof value.email === "string" ? value.email : null,
    phoneE164: typeof value.phoneE164 === "string" ? value.phoneE164 : null,
    channels: { email: channels.email, sms: channels.sms },
    websiteIds,
    active: value.active,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    createdByUid: typeof value.createdByUid === "string" ? value.createdByUid : undefined,
    updatedByUid: typeof value.updatedByUid === "string" ? value.updatedByUid : undefined,
  };
}

function recipientToInput(recipient: BookingRecipient): BookingRecipientInput {
  return {
    name: recipient.name,
    email: recipient.email ?? "",
    phone: recipient.phoneE164 ?? "",
    channels: { ...recipient.channels },
    websiteIds: [...recipient.websiteIds],
    active: recipient.active,
  };
}

function getFormError(input: BookingRecipientInput) {
  if (!input.name.trim()) return "Recipient name is required.";
  if (input.websiteIds.length === 0) return "Select at least one website.";
  if (!input.channels.email && !input.channels.sms) return "Select email, SMS, or both.";
  if (input.channels.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return "Enter a valid recipient email address.";
  }
  if (input.channels.sms) {
    const phone = input.phone.trim().replace(/[\s().-]/g, "");
    const normalized = phone.startsWith("00") ? `+${phone.slice(2)}` : phone;
    if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
      return "Use an international phone number, for example +61412345678.";
    }
  }
  return null;
}

export function AdminBookingRecipients() {
  const db = useMemo(() => getClientDb(), []);
  const functions = useMemo(() => getClientFunctions(), []);
  const [recipients, setRecipients] = useState<BookingRecipient[]>([]);
  const [form, setForm] = useState<BookingRecipientInput>(() => ({ ...emptyForm }));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return onSnapshot(
      collection(db, "bookingRecipients"),
      (snapshot) => {
        const next = snapshot.docs
          .map((document) => asRecipient(document.id, document.data()))
          .filter((recipient): recipient is BookingRecipient => recipient !== null)
          .sort((first, second) => {
            if (first.active !== second.active) return first.active ? -1 : 1;
            return first.name.localeCompare(second.name);
          });
        setRecipients(next);
        setLoading(false);
      },
      (snapshotError) => {
        setError(snapshotError.message);
        setLoading(false);
      },
    );
  }, [db]);

  const activeCount = recipients.filter((recipient) => recipient.active).length;

  function resetForm() {
    setForm({ ...emptyForm, channels: { ...emptyForm.channels }, websiteIds: [...WEBSITE_IDS] });
    setEditingId(null);
  }

  function toggleWebsite(websiteId: WebsiteId, checked: boolean) {
    setForm((current) => ({
      ...current,
      websiteIds: checked
        ? [...new Set([...current.websiteIds, websiteId])]
        : current.websiteIds.filter((id) => id !== websiteId),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const validationError = getFormError(form);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const updateRecipient = httpsCallable<
          UpdateBookingRecipientPayload,
          BookingRecipientMutationResult
        >(functions, "updateBookingRecipient");
        await updateRecipient({ ...form, recipientId: editingId });
        setNotice("Booking recipient updated.");
      } else {
        const createRecipient = httpsCallable<
          BookingRecipientInput,
          BookingRecipientMutationResult
        >(functions, "createBookingRecipient");
        await createRecipient(form);
        setNotice("Booking recipient added.");
      }
      resetForm();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to save recipient.");
    } finally {
      setSaving(false);
    }
  }

  function editRecipient(recipient: BookingRecipient) {
    setEditingId(recipient.id);
    setForm(recipientToInput(recipient));
    setError(null);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleActive(recipient: BookingRecipient) {
    setBusyId(recipient.id);
    setError(null);
    setNotice(null);
    try {
      const updateRecipient = httpsCallable<
        UpdateBookingRecipientPayload,
        BookingRecipientMutationResult
      >(functions, "updateBookingRecipient");
      await updateRecipient({
        ...recipientToInput(recipient),
        recipientId: recipient.id,
        active: !recipient.active,
      });
      setNotice(recipient.active ? "Recipient paused." : "Recipient resumed.");
      if (editingId === recipient.id) resetForm();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update recipient.");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteRecipient(recipient: BookingRecipient) {
    if (!window.confirm(`Delete ${recipient.name} from booking recipients?`)) return;

    setBusyId(recipient.id);
    setError(null);
    setNotice(null);
    try {
      const removeRecipient = httpsCallable<
        DeleteBookingRecipientPayload,
        BookingRecipientMutationResult
      >(functions, "deleteBookingRecipient");
      await removeRecipient({ recipientId: recipient.id });
      setNotice("Booking recipient deleted.");
      if (editingId === recipient.id) resetForm();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete recipient.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto grid max-w-7xl gap-5 px-5 pb-24 pt-5 lg:grid-cols-[420px_1fr] lg:pb-5">
      <section className="h-fit rounded-md border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-navy">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-lg font-bold">{editingId ? "Edit recipient" : "Add recipient"}</h2>
          </div>
          {editingId && (
            <Button type="button" variant="outline" size="sm" onClick={resetForm}>
              <X className="h-4 w-4" aria-hidden="true" /> Cancel
            </Button>
          )}
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Notify internal operators when a new website booking is created.
        </p>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div>
            <Label htmlFor="recipient-name" className="font-bold text-navy">Name</Label>
            <Input
              id="recipient-name"
              className="mt-1"
              value={form.name}
              maxLength={120}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="Dispatch operator"
              required
            />
          </div>

          <fieldset>
            <legend className="font-bold text-navy">Websites</legend>
            <div className="mt-2 space-y-2">
              {WEBSITE_IDS.map((websiteId) => (
                <label key={websiteId} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3">
                  <Checkbox
                    checked={form.websiteIds.includes(websiteId)}
                    onCheckedChange={(checked) => toggleWebsite(websiteId, checked === true)}
                  />
                  <span className="text-sm font-semibold text-slate-700">{WEBSITES[websiteId].label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="font-bold text-navy">Delivery channels</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3">
                <Checkbox
                  checked={form.channels.email}
                  onCheckedChange={(checked) => setForm((current) => ({
                    ...current,
                    channels: { ...current.channels, email: checked === true },
                  }))}
                />
                <Mail className="h-4 w-4 text-navy" aria-hidden="true" />
                <span className="text-sm font-semibold">Email</span>
              </label>
              <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3">
                <Checkbox
                  checked={form.channels.sms}
                  onCheckedChange={(checked) => setForm((current) => ({
                    ...current,
                    channels: { ...current.channels, sms: checked === true },
                  }))}
                />
                <MessageSquareText className="h-4 w-4 text-navy" aria-hidden="true" />
                <span className="text-sm font-semibold">SMS</span>
              </label>
            </div>
          </fieldset>

          <div>
            <Label htmlFor="recipient-email" className="font-bold text-navy">
              Email {!form.channels.email && <span className="font-normal text-slate-500">(optional)</span>}
            </Label>
            <Input
              id="recipient-email"
              className="mt-1"
              type="email"
              value={form.email}
              maxLength={254}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder="operator@example.com"
              required={form.channels.email}
            />
          </div>
          <div>
            <Label htmlFor="recipient-phone" className="font-bold text-navy">
              Mobile {!form.channels.sms && <span className="font-normal text-slate-500">(optional)</span>}
            </Label>
            <Input
              id="recipient-phone"
              className="mt-1"
              type="tel"
              value={form.phone}
              maxLength={40}
              onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
              placeholder="+61412345678"
              required={form.channels.sms}
            />
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3">
            <Checkbox
              checked={form.active}
              onCheckedChange={(checked) => setForm((current) => ({ ...current, active: checked === true }))}
            />
            <span>
              <span className="block text-sm font-bold text-navy">Active</span>
              <span className="block text-xs text-slate-500">Start sending matching notifications.</span>
            </span>
          </label>

          <Button
            type="submit"
            className="w-full"
            disabled={saving || (!editingId && form.active && activeCount >= MAX_ACTIVE_RECIPIENTS)}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving…" : editingId ? "Save changes" : "Add recipient"}
          </Button>
        </form>

        {notice && <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{notice}</p>}
        {error && <p className="mt-4 rounded-md bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
      </section>

      <section className="h-fit rounded-md border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-navy">Booking recipients</h2>
              <p className="mt-1 text-sm text-slate-500">
                {activeCount} of {MAX_ACTIVE_RECIPIENTS} active recipients
              </p>
            </div>
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
              {recipients.length} total
            </span>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            If no active email recipient matches a brand, its existing admin email remains the fallback. SMS delivery requires the connected Android gateway.
          </p>
        </div>

        {loading ? (
          <p className="p-5 text-sm text-slate-500">Loading recipients…</p>
        ) : recipients.length === 0 ? (
          <div className="p-8 text-center">
            <UserPlus className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
            <p className="mt-3 font-bold text-navy">No managed recipients yet</p>
            <p className="mt-1 text-sm text-slate-500">The existing brand email fallback is still active.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recipients.map((recipient) => (
              <article key={recipient.id} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-navy">{recipient.name}</h3>
                      <span className={`rounded-md border px-2 py-0.5 text-xs font-bold ${
                        recipient.active
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-slate-100 text-slate-600"
                      }`}>
                        {recipient.active ? "Active" : "Paused"}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {recipient.websiteIds.map((websiteId) => (
                        <span key={websiteId} className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-bold text-sky-900">
                          {WEBSITES[websiteId].label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => editRecipient(recipient)} disabled={busyId === recipient.id}>
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => void toggleActive(recipient)} disabled={busyId === recipient.id}>
                      {recipient.active ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                      {recipient.active ? "Pause" : "Resume"}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => void deleteRecipient(recipient)} disabled={busyId === recipient.id} className="text-red-700 hover:text-red-800">
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                    </Button>
                  </div>
                </div>

                <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-md bg-slate-50 px-3 py-2">
                    <dt className="text-xs font-bold uppercase text-slate-500">Email</dt>
                    <dd className="mt-0.5 break-all font-medium text-slate-700">
                      {recipient.channels.email ? recipient.email : "Disabled"}
                    </dd>
                  </div>
                  <div className="rounded-md bg-slate-50 px-3 py-2">
                    <dt className="text-xs font-bold uppercase text-slate-500">SMS</dt>
                    <dd className="mt-0.5 font-medium text-slate-700">
                      {recipient.channels.sms ? recipient.phoneE164 : "Disabled"}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
