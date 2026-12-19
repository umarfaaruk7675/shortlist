/**
 * Logs are public on this repo. Employer error text and mail errors can echo
 * what was typed, so mask anything that looks like an email, phone number,
 * long number or salary before printing.
 */
export function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, '[number]')
    .replace(/(?:₹|\$|€|£|rs\.?|inr|usd)\s?[\d,.]+\s?(?:k|l|lpa|lakh|cr)?/gi, '[amount]');
}

/**
 * Messages the worker writes itself. Only these reach public logs; anything
 * else (employer validation text, browser errors) can echo what was typed and
 * stays in the private application record.
 */
const OWN = /^(No |Asks |Requires |None of the options|Unclear consent|Required checkbox|Could not |The employer asks|The form shows|This employer uses|Cancelled|Submitted, but|Something went wrong|Your resume has|The job has closed|A human-verification|Asks for a consent|optional|second resume|no resume upload|demographic)/;

export function publicDetail(detail: string | string[] | undefined): string {
  if (!detail) return '';
  const parts = (Array.isArray(detail) ? detail : [detail]).map((d) => (OWN.test(d) ? redact(d) : 'details saved in the app'));
  return [...new Set(parts)].join('; ').slice(0, 300);
}
