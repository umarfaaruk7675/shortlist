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
