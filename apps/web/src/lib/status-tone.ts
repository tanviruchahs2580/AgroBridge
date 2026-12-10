import type { BadgeTone } from "../components/ui";

/**
 * One reading of workflow status colour across orders, bookings, offers and
 * payouts: waiting is neutral, accepted work is brand, moving work is info,
 * done is success, stopped is danger. Amber is reserved for "needs you".
 */
const TONES: Record<string, BadgeTone> = {
  // waiting on someone else
  PENDING: "default",
  REQUESTED: "default",
  SUBMITTED: "default",
  PENDING_REVIEW: "default",
  CREATED: "default",
  // accepted
  CONFIRMED: "brand",
  ACCEPTED: "brand",
  APPROVED: "brand",
  ASSIGNED: "brand",
  // in motion
  IN_PROGRESS: "info",
  PROCESSING: "info",
  SHIPPED: "info",
  DISPATCHED: "info",
  IN_TRANSIT: "info",
  QC: "info",
  // done
  COMPLETED: "success",
  DELIVERED: "success",
  PAID: "success",
  SUCCEEDED: "success",
  REVIEWED: "success",
  SETTLED: "success",
  // needs the user
  UNPAID: "warning",
  PAYMENT_PENDING: "warning",
  ACTION_REQUIRED: "warning",
  // stopped
  CANCELLED: "danger",
  REJECTED: "danger",
  FAILED: "danger",
  REFUNDED: "outline",
};

export function statusTone(status: string | null | undefined): BadgeTone {
  if (!status) return "default";
  return TONES[status.toUpperCase()] ?? "default";
}
