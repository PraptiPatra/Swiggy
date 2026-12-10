// Strip personal data from Swiggy responses before anything is written to
// disk. Swiggy's data and compliance page asks builders to treat tool data as
// PII under DPDP 2023 and not to persist it longer than needed.
//
// - Phone numbers and emails are redacted anywhere.
// - Inside a saved address or location, only the id, its tag (Home, Work),
//   area and city survive. Street lines and coordinates are redacted.
// - Top-level latitude/longitude (Scenes echoes the user's resolved location
//   there) is redacted. Restaurant and venue coordinates sit deeper and stay.
// - In free text, coordinates and phone-like numbers are redacted.
// Restaurant, product and event data is public and kept.

const REDACTED = "[redacted]";

const ALWAYS_PRIVATE = /phone|mobile|email|receiver|contactName|customerName|userName|^name_?of/i;
const ADDRESS_CONTAINER = /^(addresses|address|savedLocations|saved_locations|locations|selectedAddress|deliveryAddress|userAddress|defaultAddress)$/i;
const COORDINATE = /^(lat|lng|lon|latitude|longitude)$/i;
const ADDRESS_SAFE_KEY = /(^|_)id$|Id$|category|tag|^type$|area|city|locality|isDefault|default|serviceable|pagination|page|total|hasMore/i;

export function redact<T>(value: T): T {
  return walk(value, false, "", 0) as T;
}

function walk(value: unknown, inAddress: boolean, key: string, depth: number): unknown {
  if (Array.isArray(value)) return value.map((v) => walk(v, inAddress, key, depth));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const nested = inAddress || ADDRESS_CONTAINER.test(k);
      const isPrivate = ALWAYS_PRIVATE.test(k) || (depth === 0 && COORDINATE.test(k));
      if (isPrivate && v != null && typeof v !== "object") out[k] = REDACTED;
      else out[k] = walk(v, nested, k, depth + 1);
    }
    return out;
  }
  if (inAddress && value != null && !ADDRESS_SAFE_KEY.test(key)) return REDACTED;
  if (typeof value === "string") return redactText(value);
  return value;
}

export function redactText(text: string): string {
  return text
    .replace(/(lat(?:itude)?\s*[=:]\s*)-?\d+(\.\d+)?/gi, `$1${REDACTED}`)
    .replace(/(l(?:ng|on|ongitude)\s*[=:]\s*)-?\d+(\.\d+)?/gi, `$1${REDACTED}`)
    .replace(/(?<![\w.])(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![\w])/g, REDACTED);
}
