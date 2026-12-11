/** Bengali/English UI dictionary. Keys are English identifiers; values localized. */
export type Lang = "bn" | "en";

export const dict = {
  // ── Brand / shell ──
  appName: { bn: "এগ্রোব্রিজ", en: "AgroBridge" },
  login: { bn: "লগইন", en: "Login" },
  register: { bn: "রেজিস্ট্রেশন", en: "Register" },
  logout: { bn: "লগআউট", en: "Logout" },
  fullName: { bn: "পূর্ণ নাম", en: "Full name" },
  phone: { bn: "মোবাইল নম্বর", en: "Mobile number" },
  password: { bn: "পাসওয়ার্ড", en: "Password" },
  home: { bn: "হোম", en: "Home" },
  myFarm: { bn: "আমার খামার", en: "My Farm" },
  aiAgent: { bn: "এআই কৃষি সহকারী", en: "AI Agro Agent" },
  market: { bn: "বাজার", en: "Market" },
  profile: { bn: "প্রোফাইল", en: "Profile" },
  weather: { bn: "আবহাওয়া", en: "Weather" },
  services: { bn: "সেবা", en: "Services" },
  sellCrop: { bn: "ফসল বিক্রি", en: "Sell Crop" },
  wallet: { bn: "ওয়ালেট", en: "Wallet" },
  membership: { bn: "মেম্বারশিপ", en: "Membership" },
  notifications: { bn: "নোটিফিকেশন", en: "Notifications" },
  admin: { bn: "অ্যাডমিন", en: "Admin" },
  addFarm: { bn: "নতুন খামার", en: "Add Farm" },
  addPlot: { bn: "নতুন প্লট", en: "Add Plot" },
  addCrop: { bn: "নতুন ফসল", en: "Add Crop" },
  cart: { bn: "কার্ট", en: "Cart" },
  checkout: { bn: "চেকআউট", en: "Checkout" },
  myOrders: { bn: "আমার অর্ডার", en: "My Orders" },
  bookNow: { bn: "বুক করুন", en: "Book now" },
  areaBigha: { bn: "জমির পরিমাণ (বিঘা)", en: "Area (bigha)" },
  date: { bn: "তারিখ", en: "Date" },
  submit: { bn: "জমা দিন", en: "Submit" },
  cropName: { bn: "ফসলের নাম", en: "Crop name" },
  // Select placeholders. A `<select>` whose empty option repeats the field's own
  // label renders as a chosen value ("Farm" / "Crop name") and hides what the
  // empty state means; these name the action instead.
  selectCropPrompt: { bn: "ফসল নির্বাচন করুন", en: "Select a crop" },
  quantityKg: { bn: "পরিমাণ (কেজি)", en: "Quantity (kg)" },
  qualityGrade: { bn: "মানের গ্রেড", en: "Quality grade" },
  moisturePct: { bn: "আর্দ্রতা (%)", en: "Moisture (%)" },
  netPayable: { bn: "নীট পরিশোধযোগ্য", en: "Net payable" },
  payNow: { bn: "পেমেন্ট করুন", en: "Pay now" },
  askPlaceholder: { bn: "আপনার প্রশ্ন লিখুন…", en: "Ask your question…" },
  send: { bn: "পাঠান", en: "Send" },
  lowConfidence: { bn: "নিশ্চিত উত্তর নয় — বিশেষজ্ঞের পরামর্শ নিন", en: "Low confidence — verify with an expert" },
  uploadPhoto: { bn: "ছবি আপলোড করুন", en: "Upload photo" },
  // Photos are queued for a human agronomist (status PENDING_REVIEW, no
  // classifier is wired) — the label must not promise a diagnosis.
  diseaseCheck: { bn: "রোগের ছবি জমা দিন", en: "Submit disease photo" },
  diseaseCheckHint: { bn: "একজন কৃষি বিশেষজ্ঞ ছবিটি দেখে উত্তর দেবেন। এটি স্বয়ংক্রিয় রোগ নির্ণয় নয়।", en: "An agronomist reviews each photo and replies. This is not an automatic diagnosis." },
  pendingReview: { bn: "বিশেষজ্ঞ পর্যালোচনাধীন", en: "Pending expert review" },
  reviewed: { bn: "পর্যালোচিত", en: "Reviewed" },
  farmers: { bn: "কৃষক", en: "Farmers" },
  farms: { bn: "খামার", en: "Farms" },
  orders: { bn: "অর্ডার", en: "Orders" },
  bookings: { bn: "বুকিং", en: "Bookings" },
  revenue: { bn: "রাজস্ব", en: "Revenue" },
  users: { bn: "ব্যবহারকারী", en: "Users" },
  auditLogs: { bn: "অডিট লগ", en: "Audit Logs" },
  loading: { bn: "লোড হচ্ছে…", en: "Loading…" },
  errorGeneric: { bn: "এই মুহূর্তে সেবাটি পাওয়া যাচ্ছে না। কিছুক্ষণ পরে আবার চেষ্টা করুন।", en: "Service unavailable right now. Please try again shortly." },

  // ── Auth pages ──
  registerTitle: { bn: "অ্যাকাউন্ট খুলুন", en: "Create your account" },
  phonePlaceholder: { bn: "01XXXXXXXXX", en: "01XXXXXXXXX" },
  passwordPlaceholder: { bn: "আপনার পাসওয়ার্ড", en: "Your password" },
  fullNamePlaceholder: { bn: "যেমন: করিম উদ্দিন", en: "e.g. Karim Uddin" },
  confirmPassword: { bn: "পাসওয়ার্ড নিশ্চিত করুন", en: "Confirm password" },
  signIn: { bn: "প্রবেশ করুন", en: "Sign in" },
  signUp: { bn: "অ্যাকাউন্ট তৈরি করুন", en: "Create account" },
  // Auth footers render the sentence split around a <Link>, so the lead-in and
  // the link text are separate keys (the combined noAccount/haveAccount keys
  // above stay for callers that render the whole sentence as one string).
  authNoAccountPrefix: { bn: "অ্যাকাউন্ট নেই?", en: "No account yet?" },
  authRegisterLink: { bn: "রেজিস্ট্রেশন করুন", en: "Register" },
  authHaveAccountPrefix: { bn: "অ্যাকাউন্ট আছে?", en: "Have an account?" },
  authLoginLink: { bn: "লগইন করুন", en: "Log in" },
  // ── Auth surfaces (v2 unified premium auth) ──
  showPassword: { bn: "পাসওয়ার্ড দেখান", en: "Show password" },
  hidePassword: { bn: "পাসওয়ার্ড লুকান", en: "Hide password" },
  // ── Login hero, welcome copy and features (owner mock, 2026-11-12) ──
  // The owner's approved login mock reverses two earlier calls, recorded at
  // AuthShell/Login: the h1 is the welcome and the sub-line names the task
  // (previously the other way round), and the three value bullets return below
  // the way to Register. The English side says the same thing in the same
  // register — no superlative the Bangla does not carry.
  // Kept verbatim through the 2026-12-10 redesign: owner-approved copy changes
  // only with the owner's sign-off. The audit's question about the "fair
  // prices, no middlemen" claim is an open owner decision in
  // docs/audit/2026-12-10-enterprise-audit.md, not a silent rewrite.
  authWelcome: { bn: "স্বাগতম", en: "Welcome" },
  authLoginSub: { bn: "আপনার অ্যাকাউন্টে লগইন করুন", en: "Sign in to your account" },
  authBrandLine: { bn: "AI কৃষকের হাতে", en: "AI in the farmer's hands" },
  // Owner's correction, 2026-11-12: the mock's heading reads
  // "বাংলাদেশের কৃষকের বিশিষ্ট ডিজিটাল সেবা" — no জন্য. The string had one; the
  // English keeps "for", which says the same thing in the same register without
  // the Bangla's tighter genitive.
  authFeaturesHeading: {
    bn: "বাংলাদেশের কৃষকের বিশিষ্ট ডিজিটাল সেবা",
    en: "Distinctive digital services for Bangladesh's farmers",
  },
  authFeatureDiseasePhoto: {
    bn: "ফসলের রোগের ছবি — কৃষি বিশেষজ্ঞের পর্যালোচনায়",
    en: "Crop disease photos — reviewed by an agriculture expert",
  },
  authFeatureDirectMarket: {
    bn: "সরাসরি বাজার — ন্যায্য দাম, মধ্যস্বত্বভোগী নেই",
    en: "Direct market — fair prices, no middlemen",
  },
  authFeatureServices: {
    bn: "যন্ত্রপাতি ও কৃষি সেবা এক অ্যাপেই",
    en: "Machinery and farm services in one app",
  },
  // The install control's own label. The browser shows the prompt; the copy
  // promises only what tapping it does.
  installApp: { bn: "অ্যাপ ইনস্টল করুন", en: "Install app" },
  // ── Consent capture (registration, PRD-05/AUD-150) ──
  consentLead: { bn: "আমি সম্মত আছি", en: "I agree to the" },
  consentJoin: { bn: "এবং", en: "and" },
  errConsentRequired: { bn: "চালিয়ে যেতে ব্যবহারের শর্তাবলি ও গোপনীয়তা নীতিতে সম্মতি দিন।", en: "Please accept the Terms of Service and Privacy Policy to continue." },
  // ── Password reset (features/auth/Reset.tsx) ──
  forgotPasswordLink: { bn: "পাসওয়ার্ড ভুলে গেছেন?", en: "Forgot password?" },
  resetTitle: { bn: "পাসওয়ার্ড রিসেট", en: "Reset password" },
  newPassword: { bn: "নতুন পাসওয়ার্ড", en: "New password" },
  resetSubmit: { bn: "নতুন পাসওয়ার্ড দিন", en: "Set new password" },
  resetCodeSent: { bn: "কোড পাঠানো হয়েছে — এসএমএস দেখুন।", en: "Code sent — check your SMS." },
  resetSuccess: { bn: "পাসওয়ার্ড পরিবর্তন হয়েছে — নতুন পাসওয়ার্ড দিয়ে লগইন করুন।", en: "Password changed — sign in with your new password." },
  resetChangeNumber: { bn: "অন্য নম্বর দিন", en: "Use a different number" },
  errOtpInvalid: { bn: "কোডটি সঠিক নয়।", en: "That code is not correct." },
  errOtpExpired: { bn: "কোডের মেয়াদ শেষ — নতুন কোড নিন।", en: "The code has expired — request a new one." },
  // ── TOTP second step (SEC-04) ──
  // The authenticator-code label is shared by the login second step and the
  // admin enrolment panel; the two error sentences below are the dedicated
  // copy errors-ui's code map picks for TOTP_REQUIRED / TOTP_INVALID — the
  // server's English message must not reach a Bengali screen.
  totpCodeLabel: { bn: "অ্যাপের ৬-ডিজিটের কোড", en: "6-digit code from your app" },
  errTotpRequired: {
    bn: "আপনার অ্যাকাউন্টে দ্বি-ধাপ যাচাই চালু আছে — অথেন্টিকেটর অ্যাপের ৬-সংখ্যার কোড দিন।",
    en: "Your account has two-step verification on — enter the 6-digit code from your authenticator app.",
  },
  errTotpInvalid: {
    bn: "দ্বি-ধাপ যাচাইয়ের কোড সঠিক নয় — আবার চেষ্টা করুন।",
    en: "That two-step code is not correct — try again.",
  },
  // Language toggle labels name the *target* language, so the bn value is the
  // English label and the en value is the Bengali one.
  langToggleButton: { bn: "EN", en: "বাং" },
  langSwitchAria: { bn: "Switch to English", en: "বাংলায় ফিরুন" },
  // ── Home dashboard (v2) ──
  aiFarmAttention: { bn: "আজ আবহাওয়ার সতর্কতা আছে", en: "Weather needs your attention today" },
  noActiveCrops: { bn: "কোনো সক্রিয় ফসল নেই", en: "No active crops" },
  askNow: { bn: "প্রশ্ন করুন", en: "Ask now" },
  careUrgent: { bn: "জরুরি", en: "Urgent" },
  careDueToday: { bn: "আজ করতে হবে", en: "Due today" },
  careRoutine: { bn: "রুটিন", en: "Routine" },
  totalLand: { bn: "মোট জমি (বিঘা)", en: "Total land (bigha)" },
  themeToggleAria: { bn: "ডার্ক / লাইট মোড বদলান", en: "Toggle dark mode" },
  // `langToggleAria` ("Switch language") lost its only two callers to the
  // Label-in-Name fix below and was deleted with them: the language control's
  // accessible name is now `<visible text> — <langSwitchAria>`, because a name
  // that does not contain the visible text fails WCAG 2.5.3.
  errInvalidCredentials: { bn: "মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়।", en: "Wrong mobile number or password." },
  errPhoneTaken: { bn: "এই নম্বরে একটি অ্যাকাউন্ট আছে — লগইন করুন।", en: "An account with this number already exists — log in." },
  errWeakPassword: { bn: "পাসওয়ার্ড দুর্বল — কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন।", en: "Weak password — use at least 8 strong characters." },
  // bcrypt only uses the first 72 bytes; the server refuses longer, so say it here.
  errPasswordTooLong: { bn: "পাসওয়ার্ড খুব দীর্ঘ — সর্বোচ্চ ৭২ অক্ষর।", en: "Password too long — 72 characters maximum." },
  errPhoneInvalid: { bn: "সঠিক বাংলাদেশি মোবাইল নম্বর দিন (11 সংখ্যা)।", en: "Enter a valid Bangladeshi mobile number (11 digits)." },
  errNetwork: { bn: "নেটওয়ার্ক সমস্যা — ইন্টারনেট সংযোগ দেখে নিন।", en: "Network problem — check your internet connection." },
  errValidation: { bn: "দেওয়া তথ্য সঠিক নয় — আবার দেখে নিন।", en: "The information given is invalid — please review it." },

  // ── Common actions ──
  save: { bn: "সংরক্ষণ", en: "Save" },
  cancel: { bn: "বাতিল", en: "Cancel" },
  delete: { bn: "মুছুন", en: "Delete" },
  edit: { bn: "সম্পাদনা", en: "Edit" },
  retry: { bn: "আবার চেষ্টা করুন", en: "Retry" },
  close: { bn: "বন্ধ করুন", en: "Close" },
  back: { bn: "পেছনে", en: "Back" },
  next: { bn: "পরবর্তী", en: "Next" },
  previous: { bn: "আগের", en: "Previous" },
  confirmAction: { bn: "নিশ্চিত করুন", en: "Confirm" },
  done: { bn: "সম্পন্ন", en: "Done" },
  no: { bn: "না", en: "No" },
  refresh: { bn: "রিফ্রেশ", en: "Refresh" },
  search: { bn: "খুঁজুন", en: "Search" },
  viewAll: { bn: "সব দেখুন", en: "View all" },
  viewPhoto: { bn: "ছবি দেখুন", en: "View photo" },
  casePhotoAlt: { bn: "আপলোড করা ফসলের ছবি", en: "Uploaded crop photo" },

  // ── Toasts / system messages ──
  saved: { bn: "সংরক্ষিত হয়েছে", en: "Saved" },
  sessionExpired: { bn: "সেশনের মেয়াদ শেষ — আবার লগইন করুন।", en: "Session expired — please log in again." },
  confirmTitle: { bn: "আপনি কি নিশ্চিত?", en: "Are you sure?" },
  // Honest about what the queue actually covers (ADR-0009, offlineQueueRules):
  // cart writes and order cancel/remove replay; checkout never does, and farm,
  // sell and booking writes are not queued — they fail with an error instead.
  offlineBanner: { bn: "অফলাইন — কার্টের পরিবর্তন ও অর্ডার বাতিল জমা থাকবে, সংযোগ ফিরলে পাঠানো হবে", en: "Offline — cart changes and order cancellations are kept and sent when you reconnect" },
  // A queued write the server refuses permanently (4xx) is discarded — say so
  // instead of only console.warn. {item} is one of queuedItem*.
  queuedChangeDropped: { bn: "অফলাইনে করা {item} পরিবর্তনটি সংরক্ষণ করা যায়নি — বাদ দেওয়া হয়েছে।", en: "Your offline {item} change could not be saved — it was discarded." },
  queuedItemFarmEvent: { bn: "খামার রেকর্ড", en: "farm record" },
  notFoundTitle: { bn: "পাতাটি পাওয়া যায়নি", en: "Page not found" },
  backHome: { bn: "হোমে ফিরে যান", en: "Go back home" },
  // "স্কিপ" was a transliteration that only a bilingual reader parses; this is
  // the standard Bengali phrasing for a skip link.
  skipToContent: { bn: "মূল বিষয়বস্তুতে যান", en: "Skip to content" },
  // Screen-reader name for the shell's primary nav (components/ui.tsx BottomNav).
  primaryNavAria: { bn: "প্রধান নেভিগেশন", en: "Primary navigation" },
  // The two nav landmarks (sidebar at md+, bottom bar below md) have to be
  // nameable apart; without this key the sidebar rendered as a bare `nav`.
  sidebarNavAria: { bn: "সাইডবার নেভিগেশন", en: "Sidebar navigation" },
  // Accessible name for the dot on the wallet tab: it counts offline writes still
  // waiting to sync, which is not what the old hardcoded "new notifications" said.
  queuePendingBadge: {
    bn: "{n}টি অফলাইন পরিবর্তন পাঠানোর অপেক্ষায়",
    en: "{n} offline change(s) waiting to sync",
  },
  logoutUnsyncedTitle: { bn: "পাঠানো হয়নি এমন পরিবর্তন আছে", en: "You have changes that haven't synced" },
  logoutUnsyncedBody: {
    bn: "{n}টি অফলাইন পরিবর্তন এখনো পাঠানো হয়নি। এখন লগআউট করলে সেগুলো মুছে যাবে। সংযোগ পেলে আগে সিঙ্ক হতে দিন।",
    en: "{n} offline change(s) have not been sent yet. Logging out now discards them. Let them sync first when you are online.",
  },
  logoutDiscardConfirm: { bn: "মুছে লগআউট করুন", en: "Discard and log out" },
  logoutStaySignedIn: { bn: "লগইন থাকুন", en: "Stay signed in" },
  // ── Bottom-bar labels ──
  // Short forms for the six primary tabs only. The full keys (`myFarm`,
  // `aiAgent`, `myOrders`) stay as they are: they also drive the page headings
  // and the document title, where the full phrase is correct. The old bar's
  // widest label, "এআই কৃষি সহকারী", measured 80px at 11px and wrapped to two
  // lines while its neighbours stayed on one.
  // Measured at 13px, Hind Siliguri, in the renovated bar: the widest of the six
  // is "Advisor" at 44px (600 weight) / 45px (the active tab's 700), and the
  // link's content box is 47px at 320px — 54px at 390px — so all six hold one
  // baseline down to 320px. `truncate` in BottomNav is the backstop if a future
  // label is longer, with `title` as the way back to the full text. Below 320px
  // "Advisor" no longer fits (41px box at 280px); 320 is the floor this was
  // verified to, and it is the narrowest width the rest of the app is tested at.
  navHome: { bn: "হোম", en: "Home" },
  navFarm: { bn: "খামার", en: "Farm" },
  navAdvisor: { bn: "পরামর্শ", en: "Advisor" },
  navMarket: { bn: "বাজার", en: "Market" },
  navWallet: { bn: "ওয়ালেট", en: "Wallet" },
  navOrders: { bn: "অর্ডার", en: "Orders" },

  // ── Procurement status enums ──
  statusPENDING: { bn: "অপেক্ষমাণ", en: "Pending" },
  statusAPPROVED: { bn: "অনুমোদিত", en: "Approved" },
  statusREJECTED: { bn: "প্রত্যাখ্যাত", en: "Rejected" },
  statusPAID: { bn: "পরিশোধিত", en: "Paid" },
  statusCANCELLED: { bn: "বাতিল", en: "Cancelled" },
  statusCONFIRMED: { bn: "নিশ্চিত হয়েছে", en: "Confirmed" },
  statusSHIPPED: { bn: "পাঠানো হয়েছে", en: "Shipped" },
  statusDELIVERED: { bn: "ডেলিভারি হয়েছে", en: "Delivered" },
  statusUNPAID: { bn: "অপরিশোধিত", en: "Unpaid" },
  statusREFUNDED: { bn: "ফেরত দেওয়া হয়েছে", en: "Refunded" },

  // ── Wallet transaction reason enums ──
  walletTOPUP: { bn: "টাকা যোগ", en: "Top-up" },
  walletWITHDRAWAL: { bn: "টাকা তোলা", en: "Withdrawal" },
  walletPAYMENT: { bn: "পেমেন্ট", en: "Payment" },
  walletSALE_PROCEEDS: { bn: "বিক্রয়ের অর্থ", en: "Sale proceeds" },
  walletMEMBERSHIP_FEE: { bn: "মেম্বারশিপ ফি", en: "Membership fee" },
  walletREFUND: { bn: "ফেরত", en: "Refund" },
  walletDemoCredit: { bn: "ডেমো ব্যালেন্স", en: "Demo credit" },
  walletCreditGeneric: { bn: "জমা", en: "Credit" },
  walletDebitGeneric: { bn: "খরচ", en: "Debit" },

  // ── User roles ──
  // One label per role in contracts/roles.json. Nine of these roles are issued by
  // the server but had no label, so an operator table or an audit row showing one
  // rendered the raw enum ("REGIONAL_MANAGER"). The vocabulary guard test keeps
  // this list in step with the contract.
  roleFARMER: { bn: "কৃষক", en: "Farmer" },
  roleQC_OFFICER: { bn: "গুণগত পরিদর্শক", en: "QC Officer" },
  roleADMIN: { bn: "অ্যাডমিন", en: "Admin" },
  roleSUPER_ADMIN: { bn: "সুপার অ্যাডমিন", en: "Super Admin" },
  roleREGIONAL_MANAGER: { bn: "আঞ্চলিক ব্যবস্থাপক", en: "Regional Manager" },
  roleAREA_MANAGER: { bn: "এলাকা ব্যবস্থাপক", en: "Area Manager" },
  rolePROCUREMENT_MANAGER: { bn: "ক্রয় ব্যবস্থাপক", en: "Procurement Manager" },
  roleWAREHOUSE_MANAGER: { bn: "গুদাম ব্যবস্থাপক", en: "Warehouse Manager" },
  roleCOLLECTION_MANAGER: { bn: "সংগ্রহ ব্যবস্থাপক", en: "Collection Manager" },
  roleFIELD_AGENT: { bn: "মাঠকর্মী", en: "Field Agent" },
  roleDEALER: { bn: "ডিলার", en: "Dealer" },
  roleCORPORATE: { bn: "কর্পোরেট", en: "Corporate" },
  roleCOOPERATIVE: { bn: "সমবায়", en: "Cooperative" },

  // ── Notification categories ──
  notifCategoryCRITICAL: { bn: "অত্যন্ত গুরুত্বপূর্ণ", en: "Critical" },
  notifCategoryACTION: { bn: "পদক্ষেপ প্রয়োজন", en: "Action needed" },
  notifCategoryINFO: { bn: "তথ্য", en: "Info" },

  // ── Weather advisory types → action lines ──

  // ── Structured advisor sections ──
  advisorSource: { bn: "তথ্যসূত্র", en: "Source" },
  // Shown beside a citation whose corpus entry has no recorded external source
  // or agronomist sign-off — provenance disclosure, not a warning state.
  advisorSourceUnreviewed: { bn: "বিশেষজ্ঞ-যাচাই বাকি", en: "expert review pending" },

  // ── Checkout wizard steps ──
  checkoutStepCart: { bn: "কার্ট", en: "Cart" },
  checkoutStepDelivery: { bn: "ডেলিভারি", en: "Delivery" },
  checkoutStepPayment: { bn: "পেমেন্ট", en: "Payment" },
  checkoutStepReview: { bn: "পুনরায় দেখুন", en: "Review" },
  checkoutPlaceOrder: { bn: "অর্ডার নিশ্চিত করুন", en: "Place order" },
  checkoutOrderPlaced: { bn: "অর্ডার সফলভাবে জমা হয়েছে", en: "Order placed successfully" },

  // ── Sell-crop pipeline (stepper) ──

  // ── Withdrawal ──
  withdrawTitle: { bn: "টাকা তুলুন", en: "Withdraw money" },
  withdrawAmountLabel: { bn: "টাকার পরিমাণ (৳)", en: "Amount (৳)" },
  withdrawMethodLabel: { bn: "তোলার মাধ্যম", en: "Withdrawal method" },
  withdrawMethodBKASH: { bn: "বিকাশ", en: "bKash" },
  withdrawMethodNAGAD: { bn: "নগদ", en: "Nagad" },
  withdrawMethodBANK: { bn: "ব্যাংক অ্যাকাউন্ট", en: "Bank account" },
  withdrawMinNote: { bn: "সর্বনিম্ন উত্তোলন ৳১০০", en: "Minimum withdrawal ৳100" },
  withdrawAvailable: { bn: "উত্তোলনযোগ্য ব্যালেন্স", en: "Available balance" },
  withdrawRequestBtn: { bn: "উত্তোলনের অনুরোধ", en: "Request withdrawal" },
  withdrawRequestedToast: { bn: "উত্তোলনের অনুরোধ জমা হয়েছে — ১-৩ কার্যদিবসে প্রক্রিয়া হবে।", en: "Withdrawal request submitted — processed within 1–3 business days." },
  withdrawHistory: { bn: "উত্তোলনের ইতিহাস", en: "Withdrawal history" },

  // ── Notification preferences ──
  prefsTitle: { bn: "নোটিফিকেশন সেটিংস", en: "Notification preferences" },
  prefCategoryCritical: { bn: "অত্যন্ত গুরুত্বপূর্ণ সতর্কতা", en: "Critical alerts" },
  prefCategoryAction: { bn: "পদক্ষেপ প্রয়োজন এমন বার্তা", en: "Action-needed messages" },
  prefCategoryInfo: { bn: "সাধারণ তথ্য", en: "General info" },
  prefsSavedToast: { bn: "নোটিফিকেশন সেটিংস সংরক্ষিত", en: "Notification preferences saved" },

  // ── Admin regions ──
  regionSavedToast: { bn: "অঞ্চল সংরক্ষিত হয়েছে", en: "Region saved" },

  // ── Misc pages ──
  onboarding: { bn: "প্রোফাইল সেটআপ", en: "Profile setup" },

  // ── Error code mapping (lib/errors-ui.ts) ──
  errForbidden: { bn: "এই কাজের অনুমতি নেই।", en: "You don't have permission for this action." },
  errPhoneNotVerified: { bn: "এই কাজের আগে মোবাইল নম্বর যাচাই করাতে হবে।", en: "Your phone number must be verified before this action." },
  errNotFoundGeneric: { bn: "তথ্যটি পাওয়া যায়নি।", en: "The requested item was not found." },
  errRateLimited: { bn: "অনেকবার চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।", en: "Too many attempts — please try again later." },
  errInsufficientStock: { bn: "দুঃখিত — পর্যাপ্ত স্টক নেই।", en: "Sorry — insufficient stock." },
  errInsufficientBalance: { bn: "উত্তোলনযোগ্য ব্যালেন্স পর্যাপ্ত নয় (অপেক্ষমাণ উত্তোলন বাদে)।", en: "Insufficient available balance (excluding pending withdrawals)." },
  errActiveCrop: { bn: "এই প্লটের একটি সক্রিয় ফসল আছে।", en: "This plot already has an active crop." },
  errBookingConflict: { bn: "এই সেবার জন্য আগেই একটি বুকিং আছে।", en: "A booking for this service already exists." },
  errCartConflict: { bn: "কোনো কারণে কার্টে যোগ করা যাচ্ছে না।", en: "Unable to add to cart — please try again." },
  errOfferConflict: { bn: "এই অফারের আগেই একটি প্রক্রিয়াধীন অবস্থা আছে।", en: "There is already a pending process for this offer." },
  referenceLabel: { bn: "রেফারেন্স", en: "Reference" },

  // ── Form validation ──
  errFieldRequired: { bn: "এই ঘরটি পূরণ করুন।", en: "This field is required." },
  errNameTooShort: { bn: "নাম কমপক্ষে ২ অক্ষরের হতে হবে।", en: "Name must be at least 2 characters." },
  errAreaPositive: { bn: "জমির পরিমাণ ০ থেকে বড় হতে হবে।", en: "Area must be greater than 0." },
  errAmountInvalid: { bn: "সঠিক পরিমাণ (টাকা) লিখুন।", en: "Enter a valid amount in taka." },
  // Not the same as errAmountInvalid: the sell-crop field asks for kilos, and
  // telling a farmer the invalid value is "in taka" names the wrong unit.
  errQuantityInvalid: { bn: "সঠিক পরিমাণ (কেজি) লিখুন।", en: "Enter a valid quantity in kg." },
  errAreaInvalid: { bn: "সঠিক জমির পরিমাণ দিন।", en: "Enter a valid land area." },
  errDateFuture: { bn: "সময় অবশ্যই ভবিষ্যতে হতে হবে।", en: "Time must be in the future." },
  // Server field-message patterns → localized sentence ({label} = field label).
  errValidationRequired: { bn: "{label} প্রয়োজন", en: "{label} is required" },
  errValidationInvalid: { bn: "{label} সঠিক নয়", en: "{label} is invalid" },
  errValidationTooShort: { bn: "{label} খুব ছোট", en: "{label} is too short" },
  errValidationTooLong: { bn: "{label} খুব বড়", en: "{label} is too long" },
  errValidationNumber: { bn: "{label} সংখ্যা হতে হবে", en: "{label} must be a number" },
  errValidationPositive: { bn: "{label} শূন্যের বেশি হতে হবে", en: "{label} must be greater than 0" },
  errValidationEmailUrl: { bn: "{label} বৈধ নয়", en: "{label} is not valid" },
  errValidationDuplicate: { bn: "{label} ইতিমধ্যে বিদ্যমান", en: "{label} already exists" },
  errValidationPassword: { bn: "পাসওয়ার্ড সঠিক নয়", en: "Incorrect password" },
  // ErrorBanner copy affordance (Login/Register pass these explicitly).
  errCopy: { bn: "কপি", en: "Copy" },
  errCopied: { bn: "কপি হয়েছে!", en: "Copied!" },

  // ── Home ──
  // No 👋. It was the last emoji in the UI and it sat in an <h1>, so the page's
  // most prominent line carried a decorative glyph while every icon in the app is
  // a lucide component; it also rendered inconsistently across the self-hosted
  // Bengali font faces. The greeting itself is warm enough.
  greeting: { bn: "আসসালামু আলাইকুম, {name}", en: "Hello, {name}" },
  todayTasks: { bn: "আজকের কাজ", en: "Today's tasks" },
  // A failed weather read is its own state, not an empty one: the dashboard used
  // to print a bare "—", which is indistinguishable from "no reading available".
  weatherUnavailable: { bn: "আবহাওয়ার তথ্য পাওয়া যায়নি", en: "Weather data is unavailable" },
  // The same rule for the other reads a screen can fail to complete. Each of these
  // exists because its absence let the UI assert something the app did not know:
  // "add your first farm" when the farm list had merely failed to load, a readiness
  // basis claiming weather when weather was missing, and an unread badge reading
  // "0" after a failed read.
  // (`alertsTitle`, `alertsUnavailable`, `weatherFavorable` and `regularFarmVisit`
  // were the Smart Alerts panel's copy, removed with the panel on 2026-11-12.)
  farmDataUnavailable: { bn: "খামারের তথ্য পাওয়া যায়নি", en: "Farm data is unavailable" },
  farmReadinessBasisNoWeather: {
    bn: "আবহাওয়া পাওয়া যায়নি — শুধু খামারের রেকর্ড দেখানো হচ্ছে",
    en: "Weather unavailable — showing your farm records only",
  },
  unreadCountUnavailable: { bn: "আনপড়া সংখ্যা জানা যায়নি", en: "Unread count unavailable" },
  // Accessible name for the AI chat transcript live region (role="log").
  advisorTranscriptLabel: { bn: "এআই কথোপকথন", en: "AI conversation" },
  // Screen-reader-only heading for the marketplace product grid (its cards are
  // h3 under the page h1, so the grid needs an h2 of its own).
  marketCatalogSr: { bn: "পণ্যের তালিকা", en: "Product catalogue" },
  // ── Pagination ──
  // The catalogue is a Paged response (total/totalPages) and the list used to
  // render page 1 only, silently: the remaining products existed in the payload
  // and nothing on screen said they did.
  pagerPrev: { bn: "আগের", en: "Previous" },
  pagerNext: { bn: "পরের", en: "Next" },
  pagerPageOf: { bn: "পাতা {page} / {total}", en: "Page {page} of {total}" },
  marketTotalProducts: { bn: "মোট {n}টি পণ্য", en: "{n} products in total" },
  marketSearchLabel: { bn: "পণ্য খুঁজুন", en: "Search products" },
  marketSearchPh: { bn: "পণ্যের নাম লিখুন", en: "Type a product name" },
  marketNoSearchResults: { bn: "“{q}” নামে কোনো পণ্য পাওয়া যায়নি", en: "No products match “{q}”" },
  marketClearSearch: { bn: "খোঁজ মুছুন", en: "Clear search" },
  marketCategoryFilter: { bn: "পণ্যের ক্যাটাগরি", en: "Product category" },
  // Text equivalent for the unread-notification tint, which was colour-only.
  notifUnread: { bn: "না পড়া", en: "Unread" },
  viewDetails: { bn: "বিস্তারিত দেখুন", en: "View details" },
  aiFarmHealthy: { bn: "আজ আবহাওয়ার কোনো সতর্কতা নেই", en: "No weather alerts today" },
  // Said instead of aiFarmHealthy while the forecast is loading or failed: an
  // unread forecast must never read as a clear one.
  aiFarmCheckingWeather: { bn: "আজকের আবহাওয়ার সতর্কতা দেখা হচ্ছে…", en: "Checking today's weather alerts…" },
  aiFarmNoWeather: { bn: "আজকের আবহাওয়ার সতর্কতা জানা যায়নি", en: "Today's weather alerts are unknown" },
  kmPerHour: { bn: "কিমি/ঘণ্টা", en: "km/h" },
  aiFarmHealthySub: { bn: "আপনার খামারের রেকর্ড ও আজকের আবহাওয়ার ভিত্তিতে", en: "Based on your farm records and today's weather" },
  farmReadiness: { bn: "খামারের সারসংক্ষেপ", en: "Farm summary" },
  weatherAlertsStat: { bn: "আবহাওয়া সতর্কতা", en: "Weather alerts" },
  aiFarmEmptyTitle: { bn: "শুরু করতে খামার যোগ করুন", en: "Add a farm to get started" },
  aiFarmEmptyMeter: { bn: "খামার যোগ করলে এখানে আপনার ফসল ও আবহাওয়ার সারসংক্ষেপ দেখা যাবে", en: "Your crops and weather appear here once a farm is added" },
  aiAskTitle: { bn: "এগ্রোব্রিজ AI-কে জিজ্ঞাসা করুন", en: "Ask AgroBridge AI" },
  aiActionDiagnose: { bn: "রোগের ছবি পাঠান", en: "Send disease photo" },
  aiActionPlant: { bn: "কী রোপণ করব?", en: "What to plant?" },
  aiActionFertilizer: { bn: "সার পরামর্শ", en: "Fertilizer advice" },
  aiActionWeather: { bn: "আবহাওয়া পরামর্শ", en: "Weather advice" },
  viewAllTasks: { bn: "সব কাজ দেখুন", en: "View all tasks" },
  deleteOrder: { bn: "অর্ডার মুছুন", en: "Delete order" },
  deleteOrderConfirm: { bn: "এই অর্ডারটি আপনার তালিকা থেকে মুছে ফেলা হবে।", en: "This order will be removed from your list." },
  orderDeletedToast: { bn: "অর্ডার মুছে ফেলা হয়েছে", en: "Order deleted" },
  getStarted: { bn: "শুরু করুন", en: "Get started" },
  activeCropsTitle: { bn: "চলমান ফসল", en: "Active crops" },
  humidityLabel: { bn: "আর্দ্রতা", en: "Humidity" },
  windLabel: { bn: "বাতাস", en: "Wind" },
  quickActions: { bn: "দ্রুত সেবা", en: "Quick services" },
  stageSEED: { bn: "বীজ", en: "Seed" },
  stageGERMINATION: { bn: "অঙ্কুরোদগম", en: "Germination" },
  stageVEGETATIVE: { bn: "বৃদ্ধি", en: "Vegetative" },
  stageFLOWERING: { bn: "ফুল ফোটা", en: "Flowering" },
  stageGRAIN_FRUIT_DEVELOPMENT: { bn: "দানা/ফল গঠন", en: "Grain/fruit development" },
  stageHARVEST: { bn: "ফসল তোলা", en: "Harvest" },
  weatherRiskSPRAY_WARNING: { bn: "→ আজ স্প্রে স্থগিত রাখুন", en: "→ postpone spraying today" },
  weatherRiskRAIN_WARNING: { bn: "→ সেচ বন্ধ রাখুন, নিষ্কাশন পরিষ্কার রাখুন", en: "→ hold irrigation, clear drainage" },
  weatherRiskHEAT_WARNING: { bn: "→ সকাল-বিকেলে হালকা সেচ দিন", en: "→ light irrigation morning/evening" },
  weatherRiskIRRIGATION_ADVICE: { bn: "→ ফসলের পানির চাহিদা অনুযায়ী সেচ দিন", en: "→ irrigate per crop water demand" },
  weatherRiskDISEASE_RISK: { bn: "→ প্রতিরোধমূলক ছত্রাকনাশক বিবেচনা করুন", en: "→ consider preventive fungicide" },
  weatherRiskINFO: { bn: "→ নিয়মিত খামার পরিদর্শন করুন", en: "→ keep up regular farm visits" },
  // ── Weather provenance) — when the data was fetched, from
  // which source, and whether it is a cached copy. The time shown is the
  // ORIGINAL fetch time even on a cache hit; the cached copy is labelled.
  weatherAsOf: { bn: "আবহাওয়া তথ্য: {time}", en: "Weather as of {time}" },
  weatherCachedCopy: { bn: "সংরক্ষিত কপি", en: "cached copy" },

  // ── Market / checkout wizard ──
  catAll: { bn: "সব", en: "All" },
  catSEED: { bn: "বীজ", en: "Seeds" },
  catFERTILIZER: { bn: "সার", en: "Fertilizer" },
  catBIO_INPUT: { bn: "জৈব উপকরণ", en: "Bio-inputs" },
  catCROP_PROTECTION: { bn: "কীটনাশক", en: "Crop protection" },
  catEQUIPMENT: { bn: "যন্ত্রপাতি", en: "Equipment" },
  stockLeft: { bn: "স্টক: {n}", en: "Stock: {n}" },
  outOfStock: { bn: "স্টক নেই", en: "Out of stock" },
  addToCart: { bn: "কার্টে যোগ করুন", en: "Add to cart" },
  addedToCart: { bn: "কার্টে যোগ হয়েছে", en: "Added to cart" },
  prodUnitBAG: { bn: "বস্তা", en: "bag" },
  prodUnitPACK: { bn: "প্যাকেট", en: "pack" },
  prodUnitPCS: { bn: "পিস", en: "piece" },
  prodUnitBOTTLE: { bn: "বোতল", en: "bottle" },
  incrQty: { bn: "পরিমাণ বাড়ান", en: "Increase quantity" },
  decrQty: { bn: "পরিমাণ কমান", en: "Decrease quantity" },
  removeItem: { bn: "কার্ট থেকে অপসারণ", en: "Remove from cart" },
  emptyCart: { bn: "কার্ট খালি।", en: "Your cart is empty." },
  noProducts: { bn: "এই ক্যাটাগরিতে পণ্য নেই।", en: "No products in this category yet." },
  notifUnreadSr: { bn: "টি অপঠিত নোটিফিকেশন", en: "unread notifications" },
  adminNoEntries: { bn: "কোনো এন্ট্রি নেই।", en: "No entries yet." },
  total: { bn: "মোট", en: "Total" },
  orderSubtotal: { bn: "সাব-টোটাল", en: "Subtotal" },
  orderDiscount: { bn: "ছাড় (মেম্বারশিপ)", en: "Discount (membership)" },
  orderDeliveryFee: { bn: "ডেলিভারি চার্জ", en: "Delivery fee" },
  freeLabel: { bn: "ফ্রি", en: "Free" },
  cartItemsCount: { bn: "কার্ট ({n})", en: "Cart ({n})" },
  checkoutOrderNo: { bn: "অর্ডার নং: {no}", en: "Order no.: {no}" },
  deliveryAddressLabel: { bn: "ডেলিভারি ঠিকানা", en: "Delivery address" },
  addressLabel: { bn: "ঠিকানা", en: "Address" },
  sandboxPaymentNote: { bn: "স্যান্ডবক্স মোড — কোনো প্রকৃত অর্থ লেনদেন হবে না।", en: "Sandbox mode — no real money will move." },
  paymentSuccessTitle: { bn: "পেমেন্ট সম্পন্ন হয়েছে", en: "Payment complete" },
  checkoutPlacedUnpaidTitle: { bn: "অর্ডার জমা হয়েছে, পেমেন্ট বাকি", en: "Order placed — payment pending" },
  paymentUnavailableNow: { bn: "অনলাইন পেমেন্ট এখন নেওয়া যাচ্ছে না।", en: "Online payment can't be taken right now." },
  checkoutPayLater: { bn: "পরে পেমেন্ট করব", en: "Pay later" },
  checkoutPayLaterNote: { bn: "অর্ডারটি “আমার অর্ডার”-এ থাকবে; সেখান থেকে পরে পেমেন্ট বা বাতিল করতে পারবেন।", en: "The order stays in My Orders, where you can pay for or cancel it later." },
  paymentPendingNote: { bn: "অর্ডার তৈরি হয়েছে — অনলাইন পেমেন্ট শীঘ্রই চালু হবে; এর আগে নোটিফিকেশন দেখুন।", en: "Order created — online payment is coming soon; watch your notifications meanwhile." },
  checkoutStepSuccess: { bn: "সম্পন্ন", en: "Success" },

  // Payment records shown in the wallet (payments module, read-only merge)
  paymentPurposeORDER: { bn: "অর্ডার পেমেন্ট", en: "Order payment" },
  paymentPurposeBOOKING: { bn: "সেবা বুকিং পেমেন্ট", en: "Service booking payment" },
  paymentPurposePROCUREMENT: { bn: "ফসল বিক্রির পেমেন্ট", en: "Crop sale payment" },

  // ── Wallet page ──
  balance: { bn: "ব্যালেন্স", en: "Balance" },
  // These label money tiles, so they must name the direction. The previous
  // English ("In this month" / "Out this month") read as a preposition fragment.
  monthIn: { bn: "এই মাসে আয়", en: "Income this month" },
  monthOut: { bn: "এই মাসে খরচ", en: "Expenses this month" },
  pendingWithdrawals: { bn: "অপেক্ষমাণ উত্তোলন", en: "Pending withdrawals" },
  transactionsTitle: { bn: "লেনদেন", en: "Transactions" },
  noTransactions: { bn: "কোনো লেনদেন নেই।", en: "No transactions yet." },
  membershipConfirmTitle: { bn: "মেম্বারশিপ কিনবেন?", en: "Buy this membership?" },
  // No sandbox wording here: the provider mode is only known after the intent
  // response (server-reported `providerMode`), not before the confirm dialog.
  // Tier labels live here (not labels.ts) so the tier axis sits with the copy it
  // belongs to; Wallet's plan heading, the confirm body and the admin table all
  // used to print the raw enum ("BASIC"/"GOLD") — the one axis without a map.
  membershipTierBasic: { bn: "বেসিক", en: "Basic" },
  membershipTierSilver: { bn: "সিলভার", en: "Silver" },
  membershipTierGold: { bn: "গোল্ড", en: "Gold" },
  membershipTierBronze: { bn: "ব্রোঞ্জ", en: "Bronze" },
  membershipCurrentPlan: { bn: "বর্তমান প্ল্যান", en: "Current plan" },
  membershipPlanDuration: { bn: "{days} দিনের জন্য", en: "for {days} days" },
  membershipConfirmBody: { bn: "{tier} প্ল্যানের জন্য {price} পরিশোধ করতে হবে।", en: "{price} will be charged for the {tier} plan." },
  membershipActiveToast: { bn: "{tier} মেম্বারশিপ সক্রিয় (স্যান্ডবক্স)।", en: "{tier} membership activated (sandbox)." },
  membershipExpired: { bn: "মেম্বারশিপ মেয়াদ শেষ", en: "Membership expired" },
  noWithdrawalsYet: { bn: "কোনো উত্তোলনের ইতিহাস নেই।", en: "No withdrawal history yet." },
  channelLabel: { bn: "মাধ্যম", en: "Channel" },
  destinationLabel: { bn: "গন্তব্য", en: "Destination" },

  // ── Advisor page ──
  advisoryDisclaimer: { bn: "এআই উত্তর পরামর্শমূলক — ওষুধ/সার প্রয়োগের আগে কৃষি কর্মকর্তার সাথে যাচাই করুন।", en: "AI answers are advisory — verify treatments with an agronomist before applying." },
  imageTooLarge: { bn: "ছবি ৮MB-এর কম হতে হবে।", en: "Image must be under 8MB." },
  supportHigh: { bn: "উৎস মিল: ভালো", en: "Source match: good" },
  supportModerate: { bn: "উৎস মিল: মাঝারি", en: "Source match: moderate" },
  myCases: { bn: "আমার রোগের ছবি", en: "My disease photos" },
  showLess: { bn: "কম দেখুন", en: "Show less" },
  expandDetails: { bn: "বিস্তারিত দেখুন", en: "Expand details" },
  collapseDetails: { bn: "বিস্তারিত লুকান", en: "Collapse details" },
  compressingImage: { bn: "ছবি প্রস্তুত করা হচ্ছে…", en: "Preparing image…" },
  questionInputLabel: { bn: "আপনার প্রশ্ন", en: "Your question" },
  // Which provider/mode answered and the KB content version it
  // was grounded in. Never a score/percentage — see supportLabel.ts.
  advisorModeKb: { bn: "নলেজ বেস (KB)", en: "Knowledge base (KB)" },
  advisorModeAi: { bn: "AI মডেল", en: "AI model" },
  advisorKbVersion: { bn: "KB সংস্করণ {v}", en: "KB version {v}" },
  // Advisory history + report-a-problem. Feedback rows come from
  // GET /ai/history (the only surface that carries row ids).
  advisorHistory: { bn: "আগের পরামর্শের ইতিহাস", en: "Past advisory history" },
  advisorNoHistory: { bn: "কোনো আগের পরামর্শ নেই।", en: "No previous advisories yet." },
  reportIssue: { bn: "এই উত্তরের সমস্যা জানান", en: "Report an issue about this answer" },
  reportIssueTitle: { bn: "সমস্যা জানান", en: "Report an issue" },
  reportIssueBody: { bn: "এই উত্তরটি কোথায় ভুল বা অস্পষ্ট ছিল সংক্ষেপে লিখুন।", en: "Briefly say what was wrong or unclear about this answer." },
  reportReasonLabel: { bn: "সমস্যার বিবরণ", en: "What was wrong" },
  reportSubmit: { bn: "রিপোর্ট পাঠান", en: "Send report" },
  feedbackThanks: { bn: "ধন্যবাদ — আপনার রিপোর্ট সংরক্ষিত হয়েছে।", en: "Thanks — the report was recorded." },
  feedbackReported: { bn: "রিপোর্ট করা হয়েছে", en: "Reported" },

  // ── Notifications page ──
  markAllRead: { bn: "সব পড়া হয়েছে", en: "Mark all read" },
  noNotifications: { bn: "কোনো নোটিফিকেশন নেই।", en: "No notifications." },
  tabAll: { bn: "সব", en: "All" },

  // ── Services page ──
  needFarmFirst: { bn: "বুকিং দিতে আগে “আমার খামার”-এ খামার যোগ করুন।", en: 'Add a farm under "My Farm" before booking.' },
  bookingReceivedToast: { bn: "বুকিং গৃহীত হয়েছে!", en: "Booking received!" },
  farmLabel: { bn: "খামার", en: "Farm" },
  selectFarmPrompt: { bn: "খামার নির্বাচন করুন", en: "Select a farm" },
  scheduleLabel: { bn: "সময় নির্বাচন", en: "Schedule" },
  providerDefaultOption: { bn: "সেবাদাতা (পরে নিয়োগ)", en: "Provider (assign later)" },
  providerLabel: { bn: "সেবাদাতা", en: "Provider" },
  estimatedPrice: { bn: "আনুমানিক মূল্য", en: "Estimated price" },
  myBookings: { bn: "আমার বুকিং", en: "My bookings" },
  noBookings: { bn: "কোনো বুকিং নেই।", en: "No bookings yet." },
  cancelBooking: { bn: "বুকিং বাতিল করুন", en: "Cancel booking" },
  cancelBookingBody: { bn: "বাতিল করলে এই সেবার সময়সূচি বাতিল হয়ে যাবে।", en: "Cancelling will void this service schedule." },
  cancelBookingConfirmTitle: { bn: "এই বুকিং বাতিল করবেন?", en: "Cancel this booking?" },
  keepBooking: { bn: "বুকিং রাখুন", en: "Keep booking" },
  bookingCancelledToast: { bn: "বুকিং বাতিল হয়েছে।", en: "Booking cancelled." },
  svcDRONE: { bn: "ড্রোন সেবা", en: "Drone service" },
  svcTRACTOR: { bn: "ট্রাক্টর", en: "Tractor" },
  svcCOMBINE_HARVESTER: { bn: "কম্বাইন হারভেস্টার", en: "Combine harvester" },
  svcRICE_TRANSPLANTER: { bn: "ধান রোপণ যন্ত্র", en: "Rice transplanter" },
  svcPOWER_TILLER: { bn: "পাওয়ার টিলার", en: "Power tiller" },
  svcLAND_LEVELLER: { bn: "জমি সমকরণ যন্ত্র", en: "Land leveller" },
  svcTHRESHER: { bn: "মাড়াই যন্ত্র", en: "Thresher" },
  svcSOIL_TESTING: { bn: "মাটি পরীক্ষা", en: "Soil testing" },
  svcAGRONOMIST: { bn: "কৃষি বিশেষজ্ঞ", en: "Agronomist" },
  svcOTHER: { bn: "অন্যান্য", en: "Other" },
  unitPER_BIGHA: { bn: "/ বিঘা", en: "/ bigha" },
  unitPER_ACRE: { bn: "/ একর", en: "/ acre" },
  unitPER_HOUR: { bn: "/ ঘণ্টা", en: "/ hour" },
  unitPER_DAY: { bn: "/ দিন", en: "/ day" },
  unitPER_VISIT: { bn: "/ ভিজিট", en: "/ visit" },
  unitPER_SAMPLE: { bn: "/ নমুনা", en: "/ sample" },
  unitPER_MAUND: { bn: "/ মণ", en: "/ maund" },
  unitPER_KG: { bn: "/ কেজি", en: "/ kg" },
  bsREQUESTED: { bn: "অনুরোধকৃত", en: "Requested" },
  // "নিয়োজিত" is administrative register a farmer will not parse; "কর্মী নির্ধারিত"
  // says the same thing in the words the rest of the app uses for people.
  bsASSIGNED: { bn: "কর্মী নির্ধারিত", en: "Assigned" },
  bsIN_PROGRESS: { bn: "চলমান", en: "In progress" },
  bsCOMPLETED: { bn: "সম্পন্ন", en: "Completed" },

  // ── SellCrop pipeline ──
  myOffers: { bn: "আমার ফসলের অফার", en: "My crop offers" },
  noOffers: { bn: "এখনো কোনো অফার নেই।", en: "No offers yet." },
  needFarmFirstSell: { bn: "অফার দিতে আগে একটি খামার যোগ করুন।", en: "Add a farm before making an offer." },
  newOfferTitle: { bn: "নতুন অফার", en: "New offer" },
  offerSubmittedToast: { bn: "অফার জমা হয়েছে — গুণগত যাচাইয়ের অপেক্ষায়।", en: "Offer submitted — pending QC." },
  kgUnit: { bn: "কেজি", en: "kg" },
  gradeA: { bn: "গ্রেড A", en: "Grade A" },
  gradeB: { bn: "গ্রেড B", en: "Grade B" },
  gradeC: { bn: "গ্রেড C", en: "Grade C" },
  pipeSUBMITTED: { bn: "অফার জমা", en: "Offer" },
  pipeQC: { bn: "গুণগত যাচাই", en: "QC" },
  pipePO: { bn: "ক্রয়াদেশ", en: "Purchase order" },
  pipeCOLLECTED: { bn: "সংগ্রহ", en: "Collected" },
  pipePAID: { bn: "পরিশোধিত", en: "Paid" },
  submitOfferTitle: { bn: "অফার জমা করবেন?", en: "Submit this offer?" },
  submitOfferBody: { bn: "জমা দিলে {crop} · {qty} {unit} গুণগত যাচাইয়ের সারিতে যাবে।", en: "{crop} · {qty} {unit} will enter the quality-check queue." },
  cropRICE: { bn: "ধান", en: "Rice" },
  cropWHEAT: { bn: "গম", en: "Wheat" },
  cropJUTE: { bn: "পাট", en: "Jute" },
  cropMUSTARD: { bn: "সরিষা", en: "Mustard" },
  cropMAIZE: { bn: "ভুট্টা", en: "Maize" },
  cropPOTATO: { bn: "আলু", en: "Potato" },

  // ── MyFarm ──
  farmNamePh: { bn: "খামারের নাম", en: "Farm name" },
  districtPh: { bn: "জেলা", en: "District" },
  bighaShort: { bn: "বিঘা", en: "bigha" },
  plotNamePh: { bn: "প্লটের নাম", en: "Plot name" },
  soilTypePh: { bn: "মাটির ধরন", en: "Soil type" },
  noPlotsYet: { bn: "এখনো কোনো ফসল নেই।", en: "No crops on this plot yet." },
  noFarmsYet: { bn: "কোনো খামার নেই — উপরের বোতাম থেকে যোগ করুন।", en: "No farms yet — use the button above to add one." },
  farmCreatedToast: { bn: "খামার যোগ হয়েছে", en: "Farm created" },
  plotCreatedToast: { bn: "প্লট যোগ হয়েছে", en: "Plot created" },
  cropCreatedToast: { bn: "ফসল যোগ হয়েছে", en: "Crop created" },
  plantedAtLabel: { bn: "রোপণের তারিখ", en: "Planted on" },
  myFarmViewHarvester: { bn: "হারভেস্টার দেখুন", en: "View harvester" },
  myFarmViewInputs: { bn: "ইনপুট দেখুন", en: "View inputs" },
  myFarmActiveCropsStat: { bn: "সক্রিয় ফসল", en: "Active crops" },
  myFarmPlotCount: { bn: "প্লট", en: "plots" },
  myFarmPlotsStat: { bn: "প্লট", en: "Plots" },
  myFarmListTitle: { bn: "আমার খামার তালিকা", en: "My farms" },
  myFarmStatusActive: { bn: "সচল", en: "Active" },
  myFarmNeedsAttention: { bn: "নজর দিন", en: "Needs attention" },
  myFarmViewPlots: { bn: "প্লট দেখুন", en: "View plots" },
  myFarmPlotCountOne: { bn: "প্লট", en: "plot" },
  myFarmCropCount: { bn: "সক্রিয় ফসল", en: "active crops" },
  myFarmCropCountOne: { bn: "সক্রিয় ফসল", en: "active crop" },
  myFarmNoPlots: { bn: "এই খামারে এখনো কোনো প্লট নেই।", en: "No plots on this farm yet." },

  // ── Farm-care suggestion tasks (lib/labels.ts) ──
  careTaskSeedbedCheck: { bn: "বীজতলার আর্দ্রতা পরীক্ষা করুন", en: "Check seedbed moisture" },
  // "সেচ" is irrigation, not top dressing — the bn told the farmer to water when
  // the task is to apply urea. Both now say what to do with the fertiliser.
  careTaskUreaTopDressing: { bn: "ইউরিয়া সার উপরি প্রয়োগ করুন", en: "Apply urea top dressing" },
  careTaskSeedbedMoisture: { bn: "বীজতলার আর্দ্রতা নিশ্চিত করুন", en: "Ensure seedbed moisture" },
  // "গ্যাপ" was an untranslated English loanword mid-sentence. A farmer reads
  // "যেখানে চারা ওঠেনি" without having to decode it.
  careTaskGapFilling: { bn: "যেখানে চারা ওঠেনি সেখানে লাগান", en: "Gap filling for missing plants" },
  careTaskUreaSplit: { bn: "ইউরিয়া সার কিস্তিতে প্রয়োগ করুন", en: "Apply urea top dressing (split)" },
  careTaskConsistentMoisture: { bn: "আর্দ্রতা বজায় রাখুন", en: "Maintain consistent moisture" },
  careTaskPotashTopUp: { bn: "পাতা হলদে হলে পটাশ দিন", en: "Potash top-up if leaves yellowing" },

  // ── Admin ──
  adminOnly: { bn: "এই পাতায় প্রবেশের অনুমতি নেই।", en: "You don't have permission to view this page." },
  adminControlTower: { bn: "অ্যাডমিন কন্ট্রোল টাওয়ার", en: "Admin Control Tower" },
  metricActiveFarmers: { bn: "সক্রিয় কৃষক", en: "Active farmers" },
  metricActiveCrops: { bn: "চলমান ফসল", en: "Active crops" },
  metricPendingProcurement: { bn: "অপেক্ষমাণ ক্রয়", en: "Pending procurement" },
  metricAiQueries: { bn: "এআই পরামর্শ", en: "AI queries" },
  // Placeholder copy in a search field, so it is a prompt rather than a label:
  // "খুঁজুন" (search) tells a farmer what typing does. The old lowercase
  // "name/phone" read as an internal field spec.
  searchPh: { bn: "নাম বা ফোন দিয়ে খুঁজুন", en: "Search by name or phone" },
  searchUsersAria: { bn: "ব্যবহারকারী খুঁজুন", en: "Search users" },
  breadcrumbNavAria: { bn: "ব্রেডক্রাম্ব", en: "Breadcrumb" },
  thName: { bn: "নাম", en: "Name" },
  thPhone: { bn: "ফোন", en: "Phone" },
  thRole: { bn: "ভূমিকা", en: "Role" },
  thTier: { bn: "টিয়ার", en: "Tier" },
  thStatus: { bn: "স্ট্যাটাস", en: "Status" },
  thRegion: { bn: "অঞ্চল", en: "Region" },
  regionPlaceholder: { bn: "অঞ্চল নির্ধারণ করুন", en: "Set region" },
  actionSuspend: { bn: "স্থগিত করুন", en: "Suspend" },
  actionReactivate: { bn: "পুনরায় চালু", en: "Reactivate" },
  adminYou: { bn: "আপনি", en: "You" },
  suspendConfirmTitle: { bn: "এই অ্যাকাউন্ট স্থগিত করবেন?", en: "Suspend this user?" },
  suspendConfirmBody: { bn: "{name} সাথে সাথে লগআউট হয়ে যাবেন এবং প্রবেশ করতে পারবেন না।", en: "{name} will be logged out immediately and blocked from signing in." },
  reactivateConfirmTitle: { bn: "অ্যাকাউন্ট পুনরায় চালু করবেন?", en: "Reactivate this account?" },
  userUpdatedToast: { bn: "ব্যবহারকারী হালনাগাদ হয়েছে", en: "User updated" },
  withdrawalsQueue: { bn: "উত্তোলন অনুমোদন", en: "Withdrawal approvals" },
  noWithdrawals: { bn: "অপেক্ষমাণ উত্তোলনের অনুরোধ নেই।", en: "No pending withdrawal requests." },
  actionApprove: { bn: "অনুমোদন", en: "Approve" },
  actionReject: { bn: "প্রত্যাখ্যান", en: "Reject" },
  wdApproveConfirmBody: { bn: "অনুমোদন করলে ব্যবহারকারীর ওয়ালেট থেকে {amount} ডেবিট হবে।", en: "Approving debits {amount} from the user's wallet." },
  wdRejectConfirmBody: { bn: "এই উত্তোলনের অনুরোধ প্রত্যাখ্যান করা হবে।", en: "This withdrawal request will be rejected." },
  withdrawalApprovedToast: { bn: "উত্তোলন অনুমোদিত", en: "Withdrawal approved" },
  withdrawalRejectedToast: { bn: "উত্তোলন প্রত্যাখ্যাত।", en: "Withdrawal rejected." },
  analyticsSummary: { bn: "অ্যানালিটিকস সারসংক্ষেপ ({days} দিন)", en: "Analytics summary ({days} days)" },
  analyticsHeading: { bn: "অ্যানালিটিকস", en: "Analytics" },
  statusACTIVE: { bn: "সক্রিয়", en: "Active" },
  statusSUSPENDED: { bn: "স্থগিত", en: "Suspended" },
  statusDISABLED: { bn: "নিষ্ক্রিয়", en: "Disabled" },
  roleSERVICE_PROVIDER: { bn: "সেবা প্রদানকারী", en: "Service Provider" },

  // ── Auth extras ──
  passwordHint: { bn: "(কমপক্ষে ৮ অক্ষর)", en: "(min. 8 characters)" },
  langSelectLabel: { bn: "ভাষা", en: "Language" },

  // ── Onboarding ──
  obStepOf: { bn: "ধাপ {step} / {total}", en: "Step {step} / {total}" },
  skipForNow: { bn: "এখন এড়িয়ে যান", en: "Skip for now" },
  districtExample: { bn: "যেমন: রংপুর", en: "e.g. Rangpur" },
  areaExample: { bn: "যেমন: ৫", en: "e.g. 5" },
  obDistrictTitle: { bn: "এলাকা / জেলা", en: "Area / District" },
  obAreaTitle: { bn: "জমির পরিমাণ (বিঘা)", en: "Land size (bigha)" },
  obFarmTitle: { bn: "প্রথম খামার তৈরি করুন", en: "Create first farm" },
  obFarmOptionalHint: {
    bn: "নাম না দিলে খামার তৈরি হবে না — পরে আমার খামার থেকে যোগ করতে পারবেন।",
    en: "Leave the name empty to skip this — you can add a farm later in My Farm.",
  },
  obHasFarmNote: {
    bn: "আপনার খামার আগেই যোগ করা আছে, তাই নতুন খামার তৈরি হবে না। প্লট ও ফসল যোগ করুন আমার খামার থেকে।",
    en: "You already have a farm, so no new farm will be created. Add plots and crops in My Farm.",
  },

  // ── Splash: announced once. It states only what is true when it is said:
  // the app has opened; nothing about the farm has been checked yet. ──
  splashStatusReady: { bn: "অ্যাপ খুলেছে", en: "App opened" },

  // ── Services discovery (v2: chips/search/sort/count/empty via dictionary) ──
  svcFilterAll: { bn: "সব", en: "All" },
  svcFilterMech: { bn: "যন্ত্রপাতি", en: "Machinery" },
  svcFilterAdvisory: { bn: "পরামর্শ", en: "Advisory" },
  svcFilterTest: { bn: "পরীক্ষা", en: "Testing" },
  svcFilterAria: { bn: "সেবার ধরন", en: "Service type" },
  svcSearchPh: { bn: "সেবা খুঁজুন… (ড্রোন, ট্রাক্টর, মাটি)", en: "Search services… (drone, tractor, soil)" },
  svcSearchLabel: { bn: "সেবা খুঁজুন", en: "Search services" },
  svcSortLabel: { bn: "সাজান", en: "Sort" },
  svcSortDefault: { bn: "ডিফল্ট ক্রম", en: "Default order" },
  svcSortAsc: { bn: "দাম: কম থেকে বেশি", en: "Price: Low to High" },
  svcSortDesc: { bn: "দাম: বেশি থেকে কম", en: "Price: High to Low" },
  svcCount: { bn: "{n}টি সেবা", en: "{n} services" },
  svcFoundWord: { bn: "পাওয়া গেছে", en: "found" },
  svcEmptyTitle: { bn: "কোন সেবা পাওয়া যায়নি", en: "No services found" },

  // ── Services page (hero / mini-cards / how-it-works / trust / CTA) ──
  // "Platform-listed", not "Verified": the platform onboards service providers
  // (providers:manage is an operator permission) and lists only active rows, but
  // ServiceProvider carries no verification field, so "Verified" was a trust signal
  // the product could not evidence. The body below says what is actually true.
  svcDiscoverSr: { bn: "সেবা খুঁজুন", en: "Discover services" },

  // ── Service card fallbacks (components/service/ServiceCard.tsx) ──
  svcProviderOne: { bn: "প্রদানকারী", en: "provider" },
  svcProviderMany: { bn: "প্রদানকারী", en: "providers" },
  svcPhotoIllustrative: { bn: "প্রতীকী ছবি", en: "Illustrative photo" },
  svcRatingSr: { bn: "গড় রেটিং", en: "Average rating" },
  svcRatingOne: { bn: "{n}টি রেটিং", en: "{n} rating" },
  svcRatingMany: { bn: "{n}টি রেটিং", en: "{n} ratings" },

  // ── MyOrders (v2: tabs/empty/states via dictionary) ──
  ordTabActive: { bn: "সক্রিয়", en: "Active" },
  ordTabDelivered: { bn: "ডেলিভার্ড", en: "Delivered" },
  ordEmptyTitle: { bn: "কোনো অর্ডার নেই", en: "No orders yet" },
  ordEmptyActive: { bn: "কোনো চলমান অর্ডার নেই", en: "No active orders" },
  ordEmptyDelivered: { bn: "এখনো কোনো অর্ডার ডেলিভারি হয়নি", en: "No delivered orders yet" },
  ordBrowseMarket: { bn: "বাজারে যান", en: "Go to the market" },
  ordFilterLabel: { bn: "অর্ডার ফিল্টার", en: "Filter orders" },
  ordPayTitle: { bn: "এই অর্ডারের পেমেন্ট করবেন?", en: "Pay for this order?" },
  ordPayBody: { bn: "অর্ডার {no} · নীট পরিশোধযোগ্য {amount}", en: "Order {no} · Net payable {amount}" },
  // Joins the pay prompt and the sandbox disclosure with each script's own full stop.
  ordPayBodyWithNote: { bn: "{body}। {note}", en: "{body}. {note}" },
  ordPayNotNow: { bn: "এখন নয়", en: "Not now" },
  cancelOrder: { bn: "অর্ডার বাতিল করুন", en: "Cancel order" },
  keepOrder: { bn: "অর্ডার রাখুন", en: "Keep order" },
  cancelOrderTitle: { bn: "অর্ডার বাতিল করবেন?", en: "Cancel this order?" },
  cancelOrderBody: { bn: "অর্ডার {no} বাতিল হবে এবং পণ্যগুলো মজুতে ফেরত যাবে। এটি আর ফেরানো যাবে না।", en: "Order {no} will be cancelled and its items returned to stock. This can't be undone." },
  orderCancelledToast: { bn: "অর্ডার বাতিল হয়েছে", en: "Order cancelled" },
  ordItemsTitle: { bn: "পণ্যসমূহ", en: "Items" },
  ordLastUpdated: { bn: "সর্বশেষ হালনাগাদ", en: "Last updated" },
  ordNoAddress: { bn: "এই অর্ডারে ডেলিভারি ঠিকানা লেখা হয়নি।", en: "No delivery address was recorded for this order." },
  // GET /orders answers with a capped slice (100) plus X-Total-Count, so a
  // longer history is truncated by the API and the screen must say so instead of
  // presenting a partial list as the whole one. There is no page parameter on
  // that route, so this states the window rather than offering a pager.
  ordersTruncatedNotice: { bn: "সর্বশেষ {shown}টি অর্ডার দেখানো হচ্ছে — আপনার মোট {total}টি অর্ডার আছে।", en: "Showing your latest {shown} orders — you have {total} in total." },
  ordPaymentLabel: { bn: "পেমেন্ট", en: "Payment" },
  ordReceiverLabel: { bn: "গ্রহণকারী", en: "Recipient" },

  // ── App shell (2026-12 redesign) ──
  accountMenuAria: { bn: "অ্যাকাউন্ট মেনু", en: "Account menu" },
  navGroupFarming: { bn: "চাষাবাদ", en: "Farming" },
  navGroupTrade: { bn: "কেনাবেচা ও টাকা", en: "Trade & money" },
  navGroupAccount: { bn: "অ্যাকাউন্ট", en: "Account" },
  moreDestinations: { bn: "আরও", en: "More" },
  pageLoading: { bn: "পাতা লোড হচ্ছে", en: "Loading page" },

  // ── Settings / account ──
  settings: { bn: "সেটিংস", en: "Settings" },
  emailOptional: { bn: "ইমেইল (ঐচ্ছিক)", en: "Email (optional)" },
  districtLabel: { bn: "জেলা", en: "District" },
  upazilaLabel: { bn: "উপজেলা", en: "Upazila" },
  districtWeatherHintShort: { bn: "জেলা অনুযায়ী আবহাওয়া", en: "Weather by district" },
  language: { bn: "ভাষা", en: "Language" },
  languageAppliesNow: { bn: "বদলালে সাথে সাথে পুরো অ্যাপে প্রযোজ্য হবে", en: "Applies to the whole app as soon as you change it" },
  securityTitle: { bn: "নিরাপত্তা", en: "Security" },
  settingsSectionsAria: { bn: "সেটিংসের অংশ", en: "Settings sections" },
  profileSavedToast: { bn: "প্রোফাইল সংরক্ষণ হয়েছে", en: "Profile saved" },
  phoneVerification: { bn: "ফোন যাচাই", en: "Phone verification" },
  verifiedLabel: { bn: "যাচাইকৃত", en: "Verified" },
  notVerifiedLabel: { bn: "যাচাই হয়নি", en: "Not verified" },
  // The constraint, not the instructions: the button below it says "Send code".
  phoneVerifyWhy: { bn: "টাকা তোলার আগে যাচাই প্রয়োজন", en: "Required before withdrawing" },
  sendCode: { bn: "কোড পাঠান", en: "Send code" },
  resendCode: { bn: "আবার পাঠান", en: "Resend" },
  otpCodeLabel: { bn: "৬ সংখ্যার কোড", en: "6-digit code" },
  devCodeHint: { bn: "ডেভেলপমেন্ট কোড", en: "Development code" },
  verify: { bn: "যাচাই করুন", en: "Verify" },
  otpSentToast: { bn: "কোড পাঠানো হয়েছে", en: "Code sent" },
  phoneVerifiedToast: { bn: "ফোন যাচাই সম্পন্ন", en: "Phone verified" },
  errOtpFormat: { bn: "৬ সংখ্যার কোড দিন।", en: "Enter the 6-digit code." },
  errEmailInvalid: { bn: "সঠিক ইমেইল দিন।", en: "Enter a valid email." },
  legalTitle: { bn: "নীতিমালা", en: "Policies" },
  privacyPolicy: { bn: "গোপনীয়তা নীতি", en: "Privacy Policy" },
  termsOfService: { bn: "ব্যবহারের শর্তাবলি", en: "Terms of Service" },
  dataDeletionInfo: { bn: "অ্যাকাউন্ট ও তথ্য মুছে ফেলা", en: "Delete account & data" },
  accountTitle: { bn: "অ্যাকাউন্ট", en: "Account" },
  deleteAccountWarning: {
    bn: "অ্যাকাউন্ট মুছে ফেললে আপনার নাম, ফোন, ইমেইল ও পাসওয়ার্ড সাথে সাথে মুছে যাবে এবং আর লগইন করা যাবে না। আর্থিক রেকর্ড আইন অনুযায়ী ৫ বছর আপনার পরিচয় ছাড়া সংরক্ষিত থাকে।",
    en: "Deleting your account erases your name, phone, email and password immediately and you will not be able to sign in again. Financial records are kept 5 years without your identifying details, as required by law.",
  },
  deleteAccount: { bn: "অ্যাকাউন্ট মুছে ফেলুন", en: "Delete account" },
  deleteAccountTitle: { bn: "অ্যাকাউন্ট মুছে ফেলবেন?", en: "Delete your account?" },
  deleteAccountBody: {
    bn: "এই কাজটি ফেরানো যাবে না। চলমান অর্ডার বা নিষ্পত্তির অপেক্ষায় থাকা উত্তোলন থাকলে আগে সেগুলো শেষ করতে হবে।",
    en: "This cannot be undone. If an order is still in progress or a withdrawal is awaiting settlement, resolve it first.",
  },
  deleteAccountConfirm: { bn: "হ্যাঁ, মুছে ফেলুন", en: "Yes, delete" },
  accountDeletedToast: { bn: "অ্যাকাউন্ট মুছে ফেলা হয়েছে", en: "Account deleted" },
  // ── Step-up verification (SEC-04) ──
  // The fresh one-time code a sensitive action must carry: account deletion and
  // wallet withdrawals both request it on the signed-in account's phone and
  // submit it as `otp`. The sent confirmation reads inline, next to the input
  // it unlocks — a toast disappears before the code arrives by SMS.
  stepUpSendCode: { bn: "ভেরিফিকেশন কোড পাঠান", en: "Send verification code" },
  stepUpSent: { bn: "কোড পাঠানো হয়েছে — মোবাইলে দেখুন।", en: "Code sent — check your phone." },
  // Waived deployments (placeholder SMS — the code can be issued but never
  // delivered): the widget discloses the waiver and the gated action proceeds
  // without it, exactly as it did before SEC-04 shipped.
  stepUpWaived: {
    bn: "এই সাইটে এসএমএস এখনো চালু নয় — যাচাই কোড ছাড়াই এগিয়ে যেতে পারবেন।",
    en: "SMS delivery is not configured on this site — you can continue without a verification code.",
  },
  // ── Administrator two-step verification panel (SEC-04) ──
  // Enrolment is an admin-tier control (the roles that approve withdrawals,
  // refunds and payouts); the panel lives in Settings under its own title.
  totpEnabledTitle: { bn: "দ্বি-ধাপ যাচাই (অ্যাডমিন)", en: "Two-step verification (admin)" },
  totpEnableHint: {
    bn: "চালু করলে এই অ্যাকাউন্টে লগইনের সময় অথেন্টিকেটর অ্যাপের কোডও লাগবে।",
    en: "Once on, signing in to this account will also ask for the authenticator app code.",
  },
  totpEnableBtn: { bn: "দ্বি-ধাপ যাচাই চালু করুন", en: "Enable two-step verification" },
  totpDisableBtn: { bn: "দ্বি-ধাপ যাচাই বন্ধ করুন", en: "Disable two-step verification" },
  totpEnabledBadge: { bn: "চালু আছে", en: "Enabled" },
  // What the secret block below it is for: add it to the authenticator app.
  totpSecretHint: {
    bn: "নিচের কী বা লিঙ্কটি আপনার অথেন্টিকেটর অ্যাপে যোগ করুন, তারপর অ্যাপের ৬-সংখ্যার কোড দিয়ে নিশ্চিত করুন।",
    en: "Add the key or link below to your authenticator app, then confirm with its 6-digit code.",
  },
  totpActivatedToast: { bn: "দ্বি-ধাপ যাচাই চালু হয়েছে।", en: "Two-step verification is on." },
  totpDisabledToast: { bn: "দ্বি-ধাপ যাচাই বন্ধ হয়েছে।", en: "Two-step verification is off." },
  // ── Personal data export ──
  dataExportTitle: { bn: "আমার ডেটা", en: "My data" },
  // Scope in one line: what is in the file, and the one thing that is not.
  dataExportHint: {
    bn: "প্রোফাইল, খামার, অর্ডার ও ওয়ালেট — পাসওয়ার্ড ছাড়া, JSON ফাইলে।",
    en: "Profile, farms, orders, wallet — everything but your password, as JSON.",
  },
  downloadMyData: { bn: "আমার ডেটা ডাউনলোড করুন", en: "Download my data" },
  dataExportReadyToast: { bn: "ডাউনলোড শুরু হয়েছে", en: "Download started" },
  dataExportFailedToast: {
    bn: "ডেটা ডাউনলোড করা যায়নি — একটু পরে আবার চেষ্টা করুন",
    en: "Could not download your data — please try again",
  },
  appVersionLabel: { bn: "সংস্করণ", en: "Version" },
  accountIdLabel: { bn: "অ্যাকাউন্ট আইডি", en: "Account ID" },

  // ── Legal pages / wallet meta ──
  legalLastUpdated: { bn: "সর্বশেষ হালনাগাদ", en: "Last updated" },
  legalNavAria: { bn: "আইনি নথি", en: "Legal documents" },
  legalVersionLabel: { bn: "নীতির সংস্করণ", en: "Policy version" },
  legalContentsTitle: { bn: "এই পৃষ্ঠায়", en: "On this page" },
  // Was "মেয়াদ শেষ {days} দিনে" / "Expires in {days}d": the bn put the count
  // after the verb and the en abbreviated to a bare "d". Both now read as a
  // sentence with the unit spelled out.
  walletExpiresIn: { bn: "{days} দিনে মেয়াদ শেষ হবে", en: "Expires in {days} days" },

  // ── Offline queue outcomes (lib/offlineQueue.ts → App.tsx toasts) ──
  // A flush that saved at least one queued change reports the count.
  // No ✅ prefix in these two: ToastProvider already renders the success tick as
  // an icon (components/ui.tsx), so the emoji drew a second one and was the only
  // emoji in an otherwise lucide-only icon language.
  queueSyncedToastOne: { bn: "অফলাইনে করা {n}টি পরিবর্তন সিঙ্ক হয়েছে।", en: "{n} queued change saved." },
  queueSyncedToastMany: { bn: "অফলাইনে করা {n}টি পরিবর্তন সিঙ্ক হয়েছে।", en: "{n} queued changes saved." },
  // 409/422 conflicts are the user's to resolve — distinct from a plain discard.
  queuedChangeConflict: { bn: "অফলাইনে করা {item} পরিবর্তনটি সার্ভারের তথ্যের সাথে মিলছে না — আপনার পর্যালোচনা দরকার।", en: "Your offline {item} change conflicts with server data — it needs your review." },
  // A queued change is only replayed for 72 h (offlineQueue.ts): past that it is
  // dropped, and the copy says why instead of the change vanishing without word.
  queuedChangeExpired: { bn: "অফলাইনে করা {item} পরিবর্তনটি ৩ দিনের মধ্যে পাঠানো যায়নি — বাদ দেওয়া হয়েছে।", en: "Your offline {item} change could not be sent within 3 days — it was discarded." },
  // Persisting the queue failed (quota/private mode): the change is held in
  // memory for this tab only and is gone at the next reload — say so at once.
  queueStorageFailed: { bn: "অফলাইনে করা পরিবর্তন ডিভাইসে সংরক্ষণ করা যায়নি — অ্যাপ বন্ধ হলে হারিয়ে যেতে পারে।", en: "Offline changes could not be saved on this device — they may be lost if the app closes." },
} as const;

export type DictKey = keyof typeof dict;

export type TVars = Record<string, string | number>;

/** Translate a key; interpolates {name}-style tokens from `vars`. */
export function t(key: DictKey, lang: Lang, vars?: TVars): string {
  const template: string = dict[key][lang];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
  );
}

/** The other UI language — one source for every bn/en toggle in the app. */
const OTHER_LANG: Record<Lang, Lang> = { bn: "en", en: "bn" };
export function otherLang(lang: Lang): Lang {
  return OTHER_LANG[lang];
}
