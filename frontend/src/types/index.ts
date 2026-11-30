/* ---------- Users and roles ---------- */
/** Roles match the backend user model: one "user" account can both buy and sell */
export type UserRole = 'admin' | 'user';
export type UserStatus = 'pending' | 'active' | 'suspended' | 'deleted';
/** Sellers can post ads once an admin approves the account; buyers browse, save and chat */
export type AccountType = 'buyer' | 'seller';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  accountType: AccountType;
  status: UserStatus;
  isEmailVerified: boolean;
  city: string | null;
  avatarUrl: string | null;
  /** Set while the person's account deletion request waits for our team */
  deletionRequestedAt: string | null;
  deletionReason: string | null;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  /** Needed by POST /auth/logout to revoke this device's session */
  sessionId: string | null;
  user: User;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
  accountType: AccountType;
}

/* ---------- Categories ---------- */
export const CATEGORY_ICON_KEYS = [
  'car',
  'motorcycle',
  'parts',
  'property',
  'land',
  'store',
  'electronics',
  'phone',
  'laptop',
  'tv',
  'camera',
  'gaming',
  'furniture',
  'sofa',
  'bed',
  'kitchen',
  'decor',
  'services',
  'cleaning',
  'truck',
  'tools',
  'education',
  'tag',
] as const;
export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

export interface CategoryField {
  fieldKey: string;
  label: string;
  inputType: 'text' | 'number' | 'select';
  required: boolean;
  filterable: boolean;
  options?: string[];
  unit?: string;
  min?: number;
  max?: number;
}

/** One node of the category tree, as the public API returns it (fields and types already inherited) */
export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  depth: number;
  /** Ids from the top-level category down to this one */
  path: string[];
  icon: CategoryIconKey;
  description: string;
  /** Only final categories (without subcategories) can hold ads */
  isLeaf: boolean;
  listingTypes: ListingType[];
  fields: CategoryField[];
  /** Live ads in this category and everything below it */
  listingCount: number;
}

/** Admin view of a category: own settings separate from what it inherits */
export interface AdminCategory {
  id: string;
  name: string;
  nameAr?: string;
  slug: string;
  parentId: string | null;
  depth: number;
  path: string[];
  description: string;
  icon: CategoryIconKey | null;
  effectiveIcon: CategoryIconKey;
  listingTypes: ListingType[];
  effectiveListingTypes: ListingType[];
  fields: CategoryField[];
  inheritedFields: CategoryField[];
  isActive: boolean;
  /** False when this category or one above it is hidden */
  isVisible: boolean;
  isLeaf: boolean;
  childCount: number;
  directListings: number;
  liveListings: number;
}

export interface CategoryPayload {
  name?: string;
  /** Shown on the Arabic site; empty means the English name is translated or shown */
  nameAr?: string;
  slug?: string;
  parentId?: string | null;
  description?: string;
  icon?: CategoryIconKey | null;
  listingTypes?: ListingType[];
  fields?: CategoryField[];
  isActive?: boolean;
}

/* ---------- Listings ---------- */
export type ListingStatus = 'draft' | 'pending_review' | 'published' | 'changes_required' | 'rejected' | 'hidden' | 'withdrawn' | 'expired';

export type ListingAvailability = 'available' | 'sold' | 'rented';
export type ListingType = 'sale' | 'rent' | 'service';

export interface ListingPhoto {
  id: string;
  url: string;
  position: number;
}

export interface SellerSummary {
  id: string;
  name: string;
  avatarUrl: string | null;
  city: string | null;
  memberSince: string;
  activeListings: number;
  /** Only on an ad's own page and the seller profile */
  trust?: SellerTrust;
}

/** Facts from the seller's history on Finovo Souq; reply figures are null until there are enough chats */
export interface SellerTrust {
  itemsSold: number;
  replyRate: number | null;
  replySpeed: 'within_hour' | 'within_hours' | 'within_day' | 'slow' | null;
  /** Set when the seller has a store whose commercial registration our team checked */
  business: { name: string; slug: string } | null;
  /** Average stars (null until the first review) and how many reviews count */
  rating: { average: number | null; count: number };
}

/** The public seller page adds followers and what the seller usually sells */
export interface SellerProfile extends SellerSummary {
  followers: number;
  /** Whether the signed-in viewer follows this seller */
  following: boolean;
  topCategories: { id: string; name: string; slug: string }[];
}

export const REVIEW_TAGS = ['responsive', 'friendly', 'reliable', 'as_described'] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number];

export interface Review {
  id: string;
  rating: number;
  tags: ReviewTag[];
  comment: string;
  /** The reviewer's side of the deal */
  reviewerRole: 'buyer' | 'seller';
  createdAt: string;
  updatedAt: string;
}

export interface PublicReview extends Review {
  reviewer: { id: string; name: string; avatarUrl: string | null };
}

export interface RatingSummary {
  average: number | null;
  count: number;
  breakdown: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface SellerReviews extends Paginated<PublicReview> {
  summary: RatingSummary;
}

/** My review of the other person in a chat; it can be written once both of us have written */
export interface ConversationReview {
  canReview: boolean;
  review: Review | null;
}

export interface FollowedSeller {
  id: string;
  name: string;
  city: string | null;
  avatarUrl: string | null;
  /** False when the seller's account is suspended or deleted */
  available: boolean;
  activeListings: number;
  store: { name: string; slug: string } | null;
  followedAt: string;
}

/** How an asking price compares with similar ads; null from the API when there are too few to say */
export interface PriceInsight {
  verdict: 'below' | 'fair' | 'above';
  typicalPrice: number;
  low: number;
  high: number;
  sampleSize: number;
  scope: 'city' | 'country';
  city: string | null;
}

export interface CityCount {
  city: string;
  count: number;
}

export type StoreStatus = 'pending' | 'verified' | 'rejected' | 'suspended';

/** A verified business page, as anyone sees it */
export interface PublicStore {
  id: string;
  slug: string;
  name: string;
  description: string;
  city: string | null;
  logoUrl: string | null;
  sellerId: string;
  verifiedAt: string | null;
  activeListings?: number;
}

/** The owner's and admins' view, with the private registration number and review state */
export interface Store extends PublicStore {
  commercialRegistration: string;
  status: StoreStatus;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStore extends Store {
  owner: { id: string; name: string; email: string } | null;
}

export interface StorePayload {
  name: string;
  description: string;
  city: string | null;
  commercialRegistration: string;
}

export interface Listing {
  id: string;
  sellerId: string;
  seller: SellerSummary;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  categoryIcon: CategoryIconKey;
  /** Breadcrumb from the top-level category down to the ad's category */
  categoryTrail: { id: string; name: string; slug: string }[];
  listingType: ListingType;
  title: string;
  description: string;
  price: number;
  /** The seller is open to offers below the asking price */
  negotiable: boolean;
  currency: 'SAR';
  city: string;
  district: string;
  attributes: Record<string, string | number>;
  status: ListingStatus;
  availability: ListingAvailability;
  photos: ListingPhoto[];
  views: number;
  moderationNote: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  /** A live ad goes offline at this time unless the seller renews it */
  expiresAt: string | null;
  /** Set while an admin promotion is running: shown first in search with a "Featured" label */
  featuredUntil: string | null;
}

export interface ListingDraftPayload {
  categoryId: string;
  listingType: ListingType;
  title: string;
  description: string;
  price: number;
  negotiable: boolean;
  city: string;
  district: string;
  attributes: Record<string, string | number>;
}

/** newest = featured first, then newest; latest = newest only */
export type ListingSort = 'newest' | 'latest' | 'price_asc' | 'price_desc';

export interface ListingSearchParams {
  q?: string;
  /** Only this seller's live ads (seller profile page) */
  seller?: string;
  /** Only ads with a running promotion */
  featured?: 'true';
  /** Category detail filters: f_<key> for lists, f_<key>_min / f_<key>_max for numbers */
  [filterKey: `f_${string}`]: string | undefined;
  city?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: ListingSort;
  page?: number;
  pageSize?: number;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/* ---------- Messaging ---------- */
export interface Conversation {
  id: string;
  /** The viewer's side of the deal */
  role: 'buyer' | 'seller';
  listingId: string;
  listingTitle: string;
  listingPrice: number;
  listingPhotoUrl: string | null;
  listingCategoryIcon: CategoryIconKey;
  listingAvailable: boolean;
  counterpart: { id: string; name: string; avatarUrl: string | null };
  lastMessage: string;
  lastMessageAt: string;
  lastMessageMine: boolean;
  unreadCount: number;
  /** Messages sent before this time have been read by the other person */
  counterpartLastReadAt: string | null;
  blockedByMe: boolean;
  blockedByThem: boolean;
}

export type MessageType = 'text' | 'image' | 'voice' | 'offer';

export type OfferStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn';

export interface MessageOffer {
  amount: number;
  status: OfferStatus;
  answeredAt: string | null;
}

export interface MessageAttachment {
  /** Signed link that expires after an hour; reload the conversation for a fresh one */
  url: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  type: MessageType;
  body: string;
  attachment: MessageAttachment | null;
  /** Set on offer messages */
  offer?: MessageOffer | null;
  deleted: boolean;
  /** Scam signs the server found in the text; the other person sees a safety warning */
  risks?: MessageRisk[];
  createdAt: string;
}

export type MessageRisk = 'payment' | 'link' | 'off_platform' | 'code' | 'meeting';

/** A chat as the safety team sees it: both people, the ad, and why it waits for review */
export interface AdminConversation {
  id: string;
  listing: { id: string; title: string; photoUrl: string | null; status: ListingStatus } | null;
  buyer: AdminChatPerson | null;
  seller: AdminChatPerson | null;
  lastMessage: string;
  lastMessageAt: string;
  blocked: boolean;
  review: { needed: boolean; flags: number; voiceNotes: number; lastFlagAt: string | null; reviewedAt: string | null };
  createdAt: string;
}

export interface AdminChatPerson {
  id: string;
  name: string;
  email: string;
  status: UserStatus;
  avatarUrl: string | null;
}

/** Deleted messages keep their content for the safety team until they are purged */
export interface AdminChatMessage extends Message {
  senderRole: 'buyer' | 'seller';
  deletedAt: string | null;
}

export interface AdminChatPage {
  conversation: AdminConversation;
  items: AdminChatMessage[];
  hasMore: boolean;
}

export type AdminChatView = 'review' | 'flagged' | 'voice' | 'all';

export interface MessagePage {
  items: Message[];
  hasMore: boolean;
}

/* ---------- Saved items and notifications ---------- */
export interface SavedSearch {
  id: string;
  label: string;
  criteria: ListingSearchParams;
  /** Notify me when a newly approved ad matches */
  alertsEnabled: boolean;
  createdAt: string;
}

export type NotificationType =
  | 'listing_approved'
  | 'changes_required'
  | 'listing_rejected'
  | 'new_message'
  | 'report_update'
  | 'system'
  | 'saved_search_match'
  | 'price_drop'
  | 'listing_expiring'
  | 'listing_expired'
  | 'listing_featured'
  | 'new_review'
  | 'followed_seller_ad'
  | 'new_offer'
  | 'offer_answered';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

/* ---------- Moderation ---------- */
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export const REPORT_REASONS = ['Prohibited item', 'Scam or fraud', 'Wrong category', 'Duplicate ad', 'Misleading price or details', 'Offensive content', 'Other'] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface ListingReport {
  id: string;
  listingId: string;
  listingTitle: string;
  reporter: { id: string; name: string };
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  createdAt: string;
}

export interface ReportSummary {
  byStatus: Record<ReportStatus, number>;
  /** Open and in-review reports, most common reason first */
  byReason: { reason: ReportReason; count: number }[];
  /** Reports received on each of the last 30 days, split by whether they are closed now */
  daily: { date: string; open: number; closed: number }[];
}

/* ---------- Dashboards ---------- */
export interface KpiMetric {
  key: string;
  label: string;
  value: number;
  previousValue: number;
  format: 'number' | 'currency' | 'percent';
}

export interface TimePoint {
  date: string;
  value: number;
}

export interface CategoryCount {
  slug: string;
  name: string;
  count: number;
}

export interface WeekdayCount {
  day: string;
  value: number;
}

export interface AdminDashboard {
  kpis: KpiMetric[];
  listingsTrend: TimePoint[];
  approvalsTrend: TimePoint[];
  categoryBreakdown: CategoryCount[];
  activityByWeekday: WeekdayCount[];
  approvalRate: number;
  pendingQueue: Listing[];
  recentReports: ListingReport[];
}

export interface StatusCount {
  status: ListingStatus;
  count: number;
}

export interface DailyEngagement {
  date: string;
  views: number;
  messages: number;
}

/** One dashboard for a "user" account: the ads they sell and the ads they follow */
export interface UserDashboard {
  kpis: KpiMetric[];
  engagement: DailyEngagement[];
  adsByStatus: StatusCount[];
  responseRate: number;
  myListings: Listing[];
  actionRequired: Listing[];
  recentConversations: Conversation[];
  savedListings: Listing[];
}

export type ModerationAction =
  | 'listing_approved'
  | 'listing_changes_requested'
  | 'listing_rejected'
  | 'listing_hidden'
  | 'seller_approved'
  | 'user_suspended'
  | 'user_reactivated'
  | 'listing_featured'
  | 'listing_unfeatured'
  | 'user_deleted'
  | 'promotion_approved'
  | 'promotion_rejected'
  | 'store_verified'
  | 'store_rejected'
  | 'store_suspended'
  | 'chat_opened'
  | 'chat_reviewed';

export interface ModerationLogEntry {
  id: string;
  action: ModerationAction;
  admin: { id: string; name: string } | null;
  listing: { id: string; title: string } | null;
  user: { id: string; name: string; email: string } | null;
  /** Set for chat_opened and chat_reviewed */
  conversationId: string | null;
  reason: string | null;
  previousStatus: string;
  newStatus: string;
  createdAt: string;
}

/* ---------- Site settings ---------- */
export type LegalPageSlug = 'help' | 'safety' | 'terms' | 'privacy';
export type SocialNetwork = 'x' | 'instagram' | 'facebook' | 'tiktok' | 'youtube';

export interface SiteContact {
  email: string;
  phone: string;
  hours: string;
  city: string;
}

/** What every visitor gets; an admin changes these without a deploy */
export interface SiteSettings {
  contact: SiteContact;
  social: Record<SocialNetwork, string>;
  announcement: { text: string; tone: 'info' | 'warning'; link: string | null } | null;
  listings: { maxPhotos: number; expiryDays: number };
  /** Paid featured ads; enabled only when the team turned it on and payments are set up */
  promotions: { enabled: boolean; currency: string; packages: PromotionPackage[] };
}

/** Feature an ad for `days` days for `price` riyals */
export interface PromotionPackage {
  days: number;
  price: number;
}

/** paid = money received and waiting for an admin; approved = the ad is featured */
export type PaymentStatus = 'pending' | 'paid' | 'approved' | 'refunded' | 'expired' | 'failed';

export interface Payment {
  id: string;
  listingId: string | null;
  listingTitle: string | null;
  user: { id: string; name: string; email: string } | null;
  days: number;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paidAt: string | null;
  featuredUntil: string | null;
  invoiceNumber: string | null;
  invoiceSent: boolean;
  reviewedAt: string | null;
  note: string | null;
  createdAt: string;
}

/** The seller's own payments, with amounts added up across all pages */
export interface MyPayments extends Paginated<Payment> {
  totals: { spent: number; refunded: number; waiting: number };
}

export interface Invoice {
  invoiceNumber: string;
  subject: string;
  /** The invoice as sent by email; built by the server with every value escaped */
  html: string;
}

export interface LegalPage {
  slug: LegalPageSlug;
  title: string;
  /** Light formatting: "## " headings, "- " list items and **bold** */
  body: string;
  /** Arabic version; empty means the English page is shown on the Arabic site */
  titleAr?: string;
  bodyAr?: string;
  updatedAt: string;
}

export interface AdminSettings {
  contact: SiteContact;
  social: Record<SocialNetwork, string>;
  announcement: { enabled: boolean; text: string; tone: 'info' | 'warning'; link: string };
  listings: { maxPhotos: number; expiryDays: number };
  promotions: { enabled: boolean; packages: PromotionPackage[]; paymentsConfigured: boolean };
  pages: Record<LegalPageSlug, Omit<LegalPage, 'slug'>>;
  updatedAt: string;
}
