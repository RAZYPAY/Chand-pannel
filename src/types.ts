export type AppCategory =
  | 'All'
  | 'Payment Panels'
  | 'Merchant Tools'
  | 'Payout & Utility'
  | 'Analytics';

export interface AppPanel {
  id: number;
  slug: string;
  name: string;
  category: Exclude<AppCategory, 'All'>;
  shortDescription: string;
  fullDescription: string;
  version: string;
  sizeLabel: string;
  logoUrl: string;
  hasApk: boolean;
  apkOriginalName: string | null;
  isPublished: boolean;
  isAuthorized: boolean;
  downloadCount: number;
  updatedAt: string;
}

export interface UserProfile {
  id: number;
  name: string;
  mobile: string;
  hasLifetimeAccess: boolean;
  membershipStatus: 'free' | 'lifetime';
  paymentStatus: 'none' | 'pending' | 'success' | 'failed';
  purchaseDate: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: number;
  userId: number;
  userName?: string;
  userMobile?: string;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  utrNumber: string | null;
  screenshotFilename: string | null;
  payerContact: string | null;
  amountPaise: number;
  currency: string;
  status: 'pending' | 'success' | 'failed';
  gatewayMode: string;
  failureReason: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

export interface DownloadHistoryItem {
  id: number;
  userId: number;
  appId: number;
  appName: string;
  downloadedAt: string;
}

export interface AdminStatus {
  claimed: boolean;
  envConfigured: boolean;
  adminEmail?: string;
}

export interface AdminOverview {
  totalUsers: number;
  lifetimeUsers: number;
  totalApps: number;
  publishedApps: number;
  totalDownloads: number;
  pendingPayments: number;
  successfulPayments: number;
  failedPayments: number;
  totalRevenueInr: number;
}
