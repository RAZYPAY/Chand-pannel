import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  ImagePlus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { DownloadHistoryItem, UserProfile } from '../types';

interface UpiConfig {
  payeeName: string;
  amountInr: number;
  upiUri: string;
}

interface UpiPaymentModalProps {
  open: boolean;
  token: string | null;
  user: UserProfile | null;
  onClose: () => void;
  onSubmitted: (updatedUser: UserProfile, sessionToken?: string, infoMessage?: string) => void;
  onVerified: (
    updatedUser: UserProfile,
    sessionToken?: string,
    downloadHistory?: DownloadHistoryItem[],
    utrNumber?: string | null
  ) => void;
  onRefreshStatus: () => Promise<UserProfile | null>;
}

const DEFAULT_UPI_URI =
  'upi://pay?pa=razypy%40ptyes&pn=CHAND+PANNEL&am=199.00&cu=INR&tn=CHAND+PANNEL+Lifetime+Access';

export function UpiPaymentModal({
  open,
  token,
  user,
  onClose,
  onSubmitted,
  onVerified,
  onRefreshStatus,
}: UpiPaymentModalProps) {
  const [tab, setTab] = useState<'submit' | 'check'>('submit');
  const [upiConfig, setUpiConfig] = useState<UpiConfig>({
    payeeName: 'CHAND PANNEL',
    amountInr: 199,
    upiUri: DEFAULT_UPI_URI,
  });
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Submit form state
  const [payerContact, setPayerContact] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    utrNumber: string | null;
    hasScreenshot: boolean;
  } | null>(null);

  // Check-by-UTR state
  const [lookupUtr, setLookupUtr] = useState('');
  const [checking, setChecking] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<{
    status: 'pending' | 'success' | 'failed';
    message: string;
  } | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLookupStatus(null);
    apiRequest<UpiConfig>('/api/upi/config')
      .then((cfg) => setUpiConfig(cfg))
      .catch(() => undefined);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    QRCode.toDataURL(upiConfig.upiUri, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0A0F29',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, upiConfig.upiUri]);

  useEffect(() => {
    if (!screenshotFile) {
      setScreenshotPreview(null);
      return;
    }
    const objectUrl = URL.createObjectURL(screenshotFile);
    setScreenshotPreview(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [screenshotFile]);

  if (!open) return null;

  const isPendingReview =
    Boolean(submittedReceipt) || user?.paymentStatus === 'pending';

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUtr = utrNumber.trim().toUpperCase();
    if (!cleanUtr && !screenshotFile) {
      setError('Enter your UTR / Transaction ID or attach a payment screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      if (cleanUtr) formData.append('utrNumber', cleanUtr);
      if (payerContact.trim()) formData.append('payerContact', payerContact.trim());
      if (screenshotFile) formData.append('screenshot', screenshotFile);

      const res = await apiRequest<{
        submitted: boolean;
        sessionToken?: string;
        user: UserProfile;
        payment: {
          utrNumber: string | null;
          hasScreenshot: boolean;
          status: 'pending';
        };
      }>('/api/upi/submit', {
        method: 'POST',
        token,
        body: formData,
        isFormData: true,
      });

      setSubmittedReceipt({
        utrNumber: res.payment.utrNumber,
        hasScreenshot: res.payment.hasScreenshot,
      });
      setUtrNumber('');
      setScreenshotFile(null);
      onSubmitted(
        res.user,
        res.sessionToken,
        'Payment proof sent to Admin. Downloads will unlock once verified.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit payment proof.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshCurrent = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const latest = await onRefreshStatus();
      if (latest?.hasLifetimeAccess) {
        onVerified(latest, undefined, undefined, submittedReceipt?.utrNumber ?? null);
      } else if (latest?.paymentStatus === 'failed') {
        setSubmittedReceipt(null);
        setError('Your submission was rejected by Admin. Please submit a valid UTR or screenshot.');
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleCheckByUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLookupStatus(null);
    setChecking(true);
    try {
      const res = await apiRequest<{
        status: 'pending' | 'success' | 'failed';
        failureReason: string | null;
        utrNumber: string | null;
        sessionToken: string;
        user: UserProfile;
        downloadHistory: DownloadHistoryItem[];
      }>('/api/upi/check-by-utr', {
        method: 'POST',
        body: { utrNumber: lookupUtr.trim().toUpperCase() },
      });

      if (res.status === 'success' && res.user.hasLifetimeAccess) {
        onVerified(res.user, res.sessionToken, res.downloadHistory, res.utrNumber);
        return;
      }

      if (res.status === 'pending') {
        onSubmitted(res.user, res.sessionToken);
        setLookupStatus({
          status: 'pending',
          message: `UTR ${res.utrNumber || ''} is awaiting Admin verification. Downloads stay locked until approved.`,
        });
        return;
      }

      onSubmitted(res.user, res.sessionToken);
      setLookupStatus({
        status: 'failed',
        message:
          res.failureReason || 'This UTR submission was rejected by Admin. Please submit valid proof.',
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to find that UTR number.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upi-modal-title"
    >
      <div className="glass-surface w-full max-w-2xl rounded-2xl p-6 sm:p-7 relative max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close payment modal"
          className="absolute top-4 right-4 w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 pr-10">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600/30 to-purple-600/30 border border-indigo-400/30 flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5 text-indigo-300" />
          </div>
          <div>
            <h2 id="upi-modal-title" className="font-display text-xl font-bold text-white">
              Unlock All APK Downloads – ₹{upiConfig.amountInr}
            </h2>
            <p className="text-xs text-slate-400">
              Scan &amp; pay ₹{upiConfig.amountInr} via UPI, then submit your screenshot or UTR for admin verification.
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left: UPI QR Card */}
          <div className="md:col-span-5 rounded-2xl bg-slate-950/75 border border-slate-800/90 p-5 flex flex-col items-center text-center">
            <span className="text-[11px] font-medium uppercase tracking-wider text-indigo-300">
              Scan with Any UPI App
            </span>

            <div className="mt-3 p-2.5 rounded-2xl bg-white shadow-lg">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`UPI QR code for ₹${upiConfig.amountInr} lifetime pass`}
                  className="w-48 h-48 block rounded-lg"
                />
              ) : (
                <div className="w-48 h-48 rounded-lg bg-slate-100 flex items-center justify-center text-xs text-slate-500">
                  Generating QR...
                </div>
              )}
            </div>

            <div className="mt-5 w-full rounded-xl bg-slate-900/90 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-300">
              <span>Lifetime Pass Amount</span>
              <span className="font-mono font-bold text-white tabular-nums">
                ₹{upiConfig.amountInr}.00
              </span>
            </div>
          </div>

          {/* Right: Proof Submission or UTR Lookup */}
          <div className="md:col-span-7 flex flex-col">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800 mb-4">
              <button
                type="button"
                onClick={() => {
                  setTab('submit');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'submit'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Submit UTR / Screenshot
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('check');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'check'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Check Status by UTR
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {tab === 'submit' && isPendingReview && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Verification Pending (Admin Review)
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Your UPI payment proof has been sent to the Admin Panel. APK downloads remain locked until the admin verifies your transaction.
                    </p>
                  </div>
                </div>

                {submittedReceipt && (
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-xs text-slate-300 space-y-1 font-mono">
                    {submittedReceipt.utrNumber && (
                      <div>UTR: {submittedReceipt.utrNumber}</div>
                    )}
                    <div>
                      Screenshot: {submittedReceipt.hasScreenshot ? 'Attached' : 'Not attached'}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={refreshing}
                    onClick={handleRefreshCurrent}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    <span>{refreshing ? 'Checking...' : 'Refresh Verification Status'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmittedReceipt(null)}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-700"
                  >
                    Submit Another
                  </button>
                </div>
              </div>
            )}

            {tab === 'submit' && !isPendingReview && (
              <form onSubmit={handleSubmitProof} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    UTR / Transaction Reference No.
                  </label>
                  <input
                    type="text"
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                    placeholder="e.g., 412398765432"
                    maxLength={40}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Your Name or Mobile (Optional)
                  </label>
                  <input
                    type="text"
                    value={payerContact}
                    onChange={(e) => setPayerContact(e.target.value)}
                    placeholder="Helps admin match your payment"
                    maxLength={80}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Upload Payment Screenshot (PNG / JPG / WebP)
                  </label>
                  {screenshotPreview ? (
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={screenshotPreview}
                          alt="Payment screenshot preview"
                          className="w-12 h-12 rounded-lg object-cover border border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">
                            {screenshotFile?.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Ready to send to Admin
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setScreenshotFile(null)}
                        aria-label="Remove screenshot"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-950/80 border border-dashed border-slate-700 hover:border-indigo-500 text-xs text-slate-300 cursor-pointer transition-colors">
                      <ImagePlus className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span>Choose payment screenshot...</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 transition-all inline-flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {submitting ? 'Submitting to Admin...' : 'Submit Proof for Verification'}
                  </span>
                </button>
              </form>
            )}

            {tab === 'check' && (
              <form onSubmit={handleCheckByUtr} className="space-y-4">
                <p className="text-xs text-slate-400">
                  Already paid ₹{upiConfig.amountInr} and submitted your UTR? Enter your UTR number below to check admin approval and unlock downloads.
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Submitted UTR Number
                  </label>
                  <input
                    type="text"
                    required
                    minLength={8}
                    maxLength={40}
                    value={lookupUtr}
                    onChange={(e) => setLookupUtr(e.target.value.toUpperCase())}
                    placeholder="Enter UTR e.g. 412398765432"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {lookupStatus && (
                  <div
                    className={`rounded-xl px-3.5 py-3 text-xs flex items-start gap-2 ${
                      lookupStatus.status === 'pending'
                        ? 'bg-amber-500/10 border border-amber-400/25 text-amber-200'
                        : lookupStatus.status === 'success'
                          ? 'bg-emerald-500/10 border border-emerald-400/25 text-emerald-200'
                          : 'bg-rose-500/10 border border-rose-500/30 text-rose-200'
                    }`}
                  >
                    {lookupStatus.status === 'pending' && (
                      <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    {lookupStatus.status === 'success' && (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    {lookupStatus.status === 'failed' && (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{lookupStatus.message}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={checking}
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Search className="w-4 h-4" />
                  <span>{checking ? 'Checking Status...' : 'Check Verification Status'}</span>
                </button>
              </form>
            )}

            <div className="mt-auto pt-4 flex items-center gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Downloads stay locked on the server until Admin verifies your UTR / screenshot.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
