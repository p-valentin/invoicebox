// Gumroad client-side license verification (zero backend required)
// Replace GUMROAD_PRODUCT_ID and GUMROAD_CHECKOUT_URL after creating the €14 product on Gumroad.

export const LICENSE_CONFIG = {
  GUMROAD_PRODUCT_ID: 'REPLACE_WITH_GUMROAD_PRODUCT_ID',
  GUMROAD_CHECKOUT_URL: 'https://gumroad.com/', // Replace with your product link
  FREE_BATCH_LIMIT: 5,
  PRICE_LABEL: '€14 one-time',
};

const STORAGE_KEY = 'invoicebox_pro_license_v1';

export function getSavedLicense() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.valid && parsed.key) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function isProActive() {
  return Boolean(getSavedLicense()?.valid);
}

export function clearLicense() {
  localStorage.removeItem(STORAGE_KEY);
}

export async function verifyAndActivateLicense(licenseKey) {
  const key = String(licenseKey || '').trim();
  if (!key) {
    return { ok: false, error: 'Please enter a license key.' };
  }

  // Local test key when product ID hasn't been configured yet (for local QA before launch)
  if (LICENSE_CONFIG.GUMROAD_PRODUCT_ID === 'REPLACE_WITH_GUMROAD_PRODUCT_ID') {
    if (key.toUpperCase() === 'DEMO-PRO-LOCAL') {
      const record = { valid: true, key, email: 'local-demo', activatedAt: new Date().toISOString() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      return { ok: true, record };
    }
    return {
      ok: false,
      error: 'Store checkout not connected yet. Use key DEMO-PRO-LOCAL to preview Pro features locally.',
    };
  }

  try {
    const body = new URLSearchParams({
      product_id: LICENSE_CONFIG.GUMROAD_PRODUCT_ID,
      license_key: key,
      increment_uses_count: 'true',
    });

    const resp = await fetch('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const data = await resp.json();
    if (data && data.success && !data.purchase?.refunded && !data.purchase?.chargebacked) {
      const record = {
        valid: true,
        key,
        email: data.purchase?.email || '',
        activatedAt: new Date().toISOString(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      return { ok: true, record };
    }

    return { ok: false, error: data?.message || 'Invalid or refunded license key.' };
  } catch {
    return { ok: false, error: 'Network error verifying key. Connect briefly once to activate.' };
  }
}
