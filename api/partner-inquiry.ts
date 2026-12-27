/**
 * Vercel Serverless Function: POST /api/partner-inquiry
 *
 * Receives Local Business Partner / Sponsor inquiries from `/partners/contact`
 * and emails them via Resend using our verified `postcardsfromthemidwest.com` domain.
 *
 * Server-side environment variables (never exposed to browser bundles):
 * - RESEND_API_KEY       (required)
 * - RESEND_FROM_EMAIL    (optional, defaults to "Postcards from the Midwest <partners@postcardsfromthemidwest.com>")
 * - SPONSORS_TO_EMAIL    (optional, defaults to "midwestpostcards@gmail.com")
 */

interface VercelReq {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status(code: number): VercelRes;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
}

interface PartnerInquiryPayload {
  name?: unknown;
  businessName?: unknown;
  email?: unknown;
  location?: unknown;
  serviceArea?: unknown;
  timing?: unknown;
  category?: unknown;
  interest?: unknown;
  foundingPartner?: unknown;
  message?: unknown;
  website?: unknown; // invisible honeypot
}

const DEFAULT_FROM = 'Postcards from the Midwest <partners@postcardsfromthemidwest.com>';
const DEFAULT_TO = 'midwestpostcards@gmail.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const INTEREST_LABELS: Readonly<Record<string, string>> = {
  'weekly-community': 'Weekly Community Sponsor (Puzzle + $50 Prize)',
  'championship-prize': 'Monthly or Annual Championship Prize Sponsor',
  'county-seasonal': 'County Presenting or Seasonal Sponsor',
  'neighbor-perk': 'Free Neighbor Perk Listing',
  'regional-statewide': 'Regional or Statewide Partnership',
  exploring: 'Just Exploring Options',
  founding: 'Founding Iowa Partner Access',
};

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function cleanSingleLine(value: unknown, maxLen: number): string {
  return cleanText(value, maxLen).replace(/[\r\n]+/g, ' ');
}

function formatInterest(raw: string): string {
  if (!raw) return '';
  const key = raw.toLowerCase();
  return INTEREST_LABELS[key] ?? raw;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parsePayload(body: unknown): PartnerInquiryPayload | null {
  if (!body) return null;
  if (typeof body === 'string') {
    if (body.length > 16_000) return null;
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' ? (parsed as PartnerInquiryPayload) : null;
    } catch {
      return null;
    }
  }
  if (typeof body === 'object') return body as PartnerInquiryPayload;
  return null;
}

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const payload = parsePayload(req.body);
  if (!payload) {
    res.status(400).json({ error: 'Please provide a valid inquiry payload.' });
    return;
  }

  // Silently swallow bot submissions that fill the hidden honeypot field.
  if (cleanSingleLine(payload.website, 200).length > 0) {
    res.status(200).json({ ok: true });
    return;
  }

  const name = cleanSingleLine(payload.name, 100);
  const businessName = cleanSingleLine(payload.businessName, 120);
  const email = cleanSingleLine(payload.email, 160).toLowerCase();
  const location = cleanSingleLine(payload.location, 120);
  const serviceArea = cleanSingleLine(payload.serviceArea, 120);
  const timing = cleanSingleLine(payload.timing, 120);
  const category = cleanSingleLine(payload.category, 100);
  const rawInterest = cleanSingleLine(payload.interest, 120);
  const interest = formatInterest(rawInterest);
  const foundingPartner = payload.foundingPartner === true || rawInterest.toLowerCase() === 'founding';
  const message = cleanText(payload.message, 2500);

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your name.' });
    return;
  }
  if (businessName.length < 2) {
    res.status(400).json({ error: 'Please enter your business or organization name.' });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid work email address.' });
    return;
  }
  if (message.length < 10) {
    res.status(400).json({ error: 'Please include a short note about your business and ideal timing.' });
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      error: 'Email delivery is not configured yet. Please email midwestpostcards@gmail.com directly.',
    });
    return;
  }

  const from = process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM;
  const to = process.env.SPONSORS_TO_EMAIL?.trim() || DEFAULT_TO;
  const subjectPrefix = foundingPartner ? '[Founding Partner Inquiry]' : '[Sponsor Inquiry]';
  const subjectLocation = serviceArea || location;
  const subject = `${subjectPrefix} ${businessName}${subjectLocation ? ` — ${subjectLocation}` : ''}`;

  const textBody = [
    foundingPartner ? 'New Founding Iowa Partner Inquiry' : 'New Local Business Partner Inquiry',
    '==================================',
    `Contact Name:     ${name}`,
    `Business:         ${businessName}`,
    `Email:            ${email}`,
    location ? `Town & State:     ${location}` : null,
    serviceArea ? `Service Area:     ${serviceArea}` : null,
    timing ? `Preferred Timing: ${timing}` : null,
    category ? `Category:         ${category}` : null,
    interest ? `Interest:         ${interest}` : null,
    foundingPartner ? 'Founding Access:  Yes (via Founding Iowa Partner CTA)' : null,
    '',
    'Message:',
    message,
    '',
    '---',
    'Sent from https://postcardsfromthemidwest.com/partners/contact',
    'Hit Reply to respond directly to this partner.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n');

  const rows: Array<[string, string]> = [
    ['Contact Name', name],
    ['Business / Org', businessName],
    ['Work Email', email],
    ...(location ? ([['Town & State', location]] as Array<[string, string]>) : []),
    ...(serviceArea ? ([['County / Service Area', serviceArea]] as Array<[string, string]>) : []),
    ...(timing ? ([['Preferred Timing', timing]] as Array<[string, string]>) : []),
    ...(category ? ([['Category', category]] as Array<[string, string]>) : []),
    ...(interest ? ([['Interested In', interest]] as Array<[string, string]>) : []),
    ...(foundingPartner ? ([['Founding Access', 'Requested Founding Iowa Partner Access']] as Array<[string, string]>) : []),
  ];

  const htmlRows = rows
    .map(
      ([label, val]) => `
        <tr>
          <td style="padding:8px 12px;font-weight:700;color:#68472c;border-bottom:1px solid #ead5b5;width:168px;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:8px 12px;color:#3a2210;border-bottom:1px solid #ead5b5;">${escapeHtml(val)}</td>
        </tr>`,
    )
    .join('');

  const htmlBody = `
    <div style="background:#f7ecd6;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#3a2210;">
      <div style="max-width:600px;margin:0 auto;background:#fffaf0;border:2px solid #c89b62;border-radius:16px;padding:24px;">
        <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#a62920;">
          Postcards from the Midwest · ${foundingPartner ? 'Founding Iowa Partners' : 'Local Business Partners'}
        </p>
        <h2 style="margin:0 0 16px;font-size:22px;color:#462309;">
          New Partnership Inquiry from ${escapeHtml(businessName)}
        </h2>
        <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:14px;">
          ${htmlRows}
        </table>
        <div style="background:#fff5e0;border:1.5px solid #dfbe90;border-radius:12px;padding:14px 16px;">
          <p style="margin:0 0 6px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#8c5220;">
            Message
          </p>
          <p style="margin:0;font-size:15px;line-height:1.55;white-space:pre-wrap;color:#3a2210;">${escapeHtml(message)}</p>
        </div>
        <p style="margin:16px 0 0;font-size:12px;color:#7c5432;">
          Submitted via postcardsfromthemidwest.com/partners/contact · Reply directly to this email to answer ${escapeHtml(name)}.
        </p>
      </div>
    </div>
  `;

  try {
    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: email,
        subject,
        html: htmlBody,
        text: textBody,
      }),
    });

    const data = (await resendResponse.json().catch(() => null)) as { id?: string; message?: string } | null;

    if (!resendResponse.ok) {
      console.error('Resend API rejected partner inquiry:', resendResponse.status, data?.message ?? 'unknown');
      res.status(502).json({
        error: 'We could not deliver your note right now. Please try again or email midwestpostcards@gmail.com directly.',
      });
      return;
    }

    res.status(200).json({ ok: true, id: data?.id ?? null });
  } catch (err) {
    console.error('Partner inquiry send failed:', err);
    res.status(502).json({
      error: 'Network issue while sending your note. Please try again or email midwestpostcards@gmail.com directly.',
    });
  }
}
