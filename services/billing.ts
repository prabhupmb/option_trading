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
};

export function openStripe(userId?: string, userEmail?: string) {
  const url = new URL(PLAN.stripeLink);
  if (userId) url.searchParams.set('client_reference_id', userId);
  if (userEmail) url.searchParams.set('prefilled_email', userEmail);
  window.open(url.toString(), '_blank');
}

/**
 * Poll users.access_level after Stripe checkout.
 * Checks on window focus + every 5s for up to 3 minutes.
 * Calls onUpgraded() when access_level becomes 'trade'.
 * Returns a cleanup function.
 */
export function pollForUpgrade(
  userEmail: string,
  onUpgraded: () => void,
): () => void {
  let stopped = false;
  const maxMs = 3 * 60 * 1000;
  const startedAt = Date.now();

  const check = async () => {
    if (stopped) return;
    if (Date.now() - startedAt > maxMs) { stop(); return; }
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
