import type { Lang } from "../../lib/i18n";

// Operator-only vocabulary. It stays in the Admin route chunk instead of the
// global dictionary (lib/i18n.ts), which ships in the entry bundle to every
// farmer's phone. Both languages are required by the type.
type Bilingual = { bn: string; en: string };

/** Client analytics event names (the `track()` calls) → operator labels. */
const EVENT_LABELS: Record<string, Bilingual> = {
  route_view: { bn: "পাতা দেখা", en: "Page views" },
  login_success: { bn: "সফল লগইন", en: "Successful sign-ins" },
  register_success: { bn: "নতুন নিবন্ধন", en: "New registrations" },
  session_expired: { bn: "সেশনের মেয়াদ শেষ", en: "Sessions expired" },
  advisory_asked: { bn: "পরামর্শের প্রশ্ন", en: "Advice questions" },
  disease_upload: { bn: "রোগের ছবি আপলোড", en: "Disease photo uploads" },
  farm_created: { bn: "খামার যোগ", en: "Farms added" },
  booking_created: { bn: "সেবা বুকিং", en: "Service bookings" },
  market_view: { bn: "বাজার দেখা", en: "Market views" },
  product_added_to_cart: { bn: "কার্টে যোগ", en: "Added to cart" },
  checkout_completed: { bn: "চেকআউট সম্পন্ন", en: "Checkouts completed" },
  checkout_payment_redirect: { bn: "পেমেন্ট পাতায় পাঠানো", en: "Sent to payment" },
  offer_submitted: { bn: "ফসল বিক্রির অফার", en: "Crop sale offers" },
  withdrawal_requested: { bn: "উত্তোলনের অনুরোধ", en: "Withdrawal requests" },
  language_switch: { bn: "ভাষা বদল", en: "Language switches" },
  dark_mode_toggle: { bn: "ডার্ক মোড বদল", en: "Dark mode switches" },
};

/** The audit actions an operator sees most often → operator labels. */
const AUDIT_LABELS: Record<string, Bilingual> = {
  AUTH_LOGIN: { bn: "লগইন", en: "Signed in" },
  AUTH_LOGIN_FAILED: { bn: "লগইন ব্যর্থ", en: "Sign-in failed" },
  AUTH_REGISTER: { bn: "নিবন্ধন", en: "Registered" },
  OTP_REQUESTED: { bn: "ওটিপি চাওয়া হয়েছে", en: "OTP requested" },
  PHONE_VERIFIED: { bn: "ফোন যাচাই হয়েছে", en: "Phone verified" },
  PASSWORD_RESET: { bn: "পাসওয়ার্ড রিসেট", en: "Password reset" },
  PROFILE_UPDATE: { bn: "প্রোফাইল হালনাগাদ", en: "Profile updated" },
  ADMIN_USER_UPDATE: { bn: "অ্যাডমিন ব্যবহারকারী হালনাগাদ করেছেন", en: "User updated by an admin" },
  CONSENT_CAPTURED: { bn: "সম্মতি রেকর্ড", en: "Consent recorded" },
  ORDER_CHECKOUT: { bn: "অর্ডার চেকআউট", en: "Order checked out" },
  ORDER_CANCELLED: { bn: "অর্ডার বাতিল", en: "Order cancelled" },
  PAYMENT_INTENT_CREATED: { bn: "পেমেন্ট শুরু", en: "Payment started" },
  PAYMENT_SUCCEEDED: { bn: "পেমেন্ট সফল", en: "Payment succeeded" },
  PAYMENT_REFUNDED: { bn: "পেমেন্ট ফেরত", en: "Payment refunded" },
  WITHDRAWAL_REQUESTED: { bn: "উত্তোলনের অনুরোধ", en: "Withdrawal requested" },
  WITHDRAWAL_APPROVE: { bn: "উত্তোলন অনুমোদন", en: "Withdrawal approved" },
  WITHDRAWAL_REJECT: { bn: "উত্তোলন প্রত্যাখ্যান", en: "Withdrawal rejected" },
  BOOKING_STATUS_CHANGED: { bn: "বুকিংয়ের অবস্থা বদল", en: "Booking status changed" },
  DISEASE_REVIEWED: { bn: "রোগের ছবি পর্যালোচনা", en: "Disease photo reviewed" },
  USER_DATA_EXPORTED: { bn: "তথ্য এক্সপোর্ট", en: "Data exported" },
  ACCOUNT_DELETED: { bn: "অ্যাকাউন্ট মুছে ফেলা", en: "Account deleted" },
  PRODUCT_CREATE: { bn: "পণ্য যোগ", en: "Product added" },
  PRODUCT_UPDATE: { bn: "পণ্য হালনাগাদ", en: "Product updated" },
};

/** `AUTH_LOGIN_FAILED` / `route_view` → "Auth login failed" / "Route view". */
export function humanizeCode(code: string): string {
  const words = code.toLowerCase().split(/[_\s.-]+/).filter(Boolean).join(" ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : code;
}

export function analyticsEventLabel(name: string, lang: Lang): string {
  const label = EVENT_LABELS[name];
  return label ? label[lang] : humanizeCode(name);
}

/** `known` is false for a code without a dictionary label (shown humanized). */
export function auditActionLabel(action: string, lang: Lang): { label: string; known: boolean } {
  const label = AUDIT_LABELS[action];
  return label ? { label: label[lang], known: true } : { label: humanizeCode(action), known: false };
}
