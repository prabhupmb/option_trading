import { supabase } from './supabase';

export const PLAN = {
  key: 'monthly',
  label: 'TradingKarna Pro',
  price: '$5',
  regularPrice: '$15',
  period: '/month',
  features: [
    'Full Signal Feed access',
    'All scanners & screens',
    'Cancel anytime',
  ],
  stripeLink: 'https://buy.stripe.com/fZu9AL48i4Rf5Ccd5cb3q01',
  paypalEnabled: false,
  paypalCreateUrl: 'https://prabhupadala01.app.n8n.cloud/webhook/tk-paypal-create',
};

export function openStripe(userId?: string, userEmail?: string) {
  const url = new URL(PLAN.stripeLink);
  if (userId) url.searchParams.set('client_reference_id', userId);
  if (userEmail) url.searchParams.set('prefilled_email', userEmail);
  window.open(url.toString(), '_blank');
}

/** PayPal visible if enabled in PLAN or ?paytest=1 was used */
export function isPaypalVisible(): boolean {
  if (PLAN.paypalEnabled) return true;
  if (sessionStorage.getItem('tk_paytest') === '1') return true;
  const params = new URLSearchParams(window.location.search);
  if (params.get('paytest') === '1') {
    sessionStorage.setItem('tk_paytest', '1');
    return true;
  }
  return false;
}

const PAYPAL_ERROR_MAP: Record<string, string> = {
  login_required: 'Please sign in again and retry.',
  account_not_found: 'Please sign in again and retry.',
  already_subscribed: 'Your account already has Pro access.',
};

/** Start PayPal checkout — redirects in same tab on success, throws on error */
export async function startPaypal(): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error('Please sign in again and retry.');

  let body: any;
  try {
    const res = await fetch(PLAN.paypalCreateUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    body = await res.json();
  } catch {
    throw new Error("PayPal isn't available right now. Please pay by card.");
  }

  if (body?.ok && body.approve_url) {
    window.location.href = body.approve_url;
    return;
  }

  const errKey = body?.error ?? '';
  throw new Error(PAYPAL_ERROR_MAP[errKey] ?? "PayPal isn't available right now. Please pay by card.");
}

/**
 * Poll users.access_level after checkout.
 * Checks on window focus + every 5s for up to 3 minutes.
 * Calls onUpgraded() when access_level becomes 'trade'.
 * Calls onTimeout() if 3 minutes pass without upgrade.
 * Returns a cleanup function.
 */
export function pollForUpgrade(
  userEmail: string,
  onUpgraded: () => void,
  onTimeout?: () => void,
): () => void {
  let stopped = false;
  const maxMs = 3 * 60 * 1000;
  const startedAt = Date.now();

  const check = async () => {
    if (stopped) return;
    if (Date.now() - startedAt > maxMs) {
      stop();
      onTimeout?.();
      return;
    }
    const { data } = await supabase
      .from('users')
      .select('access_level')
      .eq('email', userEmail)
      .maybeSingle();
    if (data?.access_level === 'trade') {
      stop();
      onUpgraded();
    }
  };

  const interval = setInterval(check, 5000);
  window.addEventListener('focus', check);

  const stop = () => {
    stopped = true;
    clearInterval(interval);
    window.removeEventListener('focus', check);
  };

  return stop;
}
