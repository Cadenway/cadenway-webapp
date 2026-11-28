// njs module of deploy/nginx.conf: where an address without a locale segment is sent.
// The locale is, in order: a supported `lang` query parameter (the former `?lang=` links), the
// `cw_locale` cookie the application writes, the supported language of `Accept-Language` with the
// highest non-zero quality (ties keep the header order), else English. Written for the njs engine
// of the pinned nginx image: no destructuring, no for...of.

const LOCALES = ['en', 'fr'];
const DEFAULT_LOCALE = 'en';

function decode(text) {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch (error) {
    // A malformed escape names neither `lang` nor a locale; anything else is a real failure.
    if (error instanceof URIError) return null;
    throw error;
  }
}

function supported(value) {
  const code = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return LOCALES.indexOf(code) >= 0 ? code : null;
}

function isLang(part) {
  return decode(part.split('=')[0]) === 'lang';
}

function requested(parts) {
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const equals = part.indexOf('=');
    if (equals < 0 || !isLang(part)) continue;
    const locale = supported(decode(part.slice(equals + 1)));
    if (locale !== null) return locale;
  }
  return null;
}

function quality(parameters) {
  let value = 1;
  for (let index = 0; index < parameters.length; index += 1) {
    const parameter = parameters[index];
    const equals = parameter.indexOf('=');
    if (equals >= 0 && parameter.slice(0, equals).trim().toLowerCase() === 'q') {
      value = Number(parameter.slice(equals + 1).trim());
    }
  }
  return value;
}

function accepted(header) {
  let best = null;
  let bestQuality = 0;
  const ranges = (header || '').split(',');
  for (let index = 0; index < ranges.length; index += 1) {
    const pieces = ranges[index].split(';');
    const locale = supported(pieces[0].split('-')[0]);
    if (locale === null) continue;
    const value = quality(pieces.slice(1));
    if (Number.isFinite(value) && value > bestQuality) {
      best = locale;
      bestQuality = value;
    }
  }
  return best;
}

// The redirect target: `/<locale>`, then the path and query as received, without `lang`.
function target(r) {
  const uri = r.variables.request_uri;
  const mark = uri.indexOf('?');
  const path = mark < 0 ? uri : uri.slice(0, mark);
  const parts = mark < 0 ? [] : uri.slice(mark + 1).split('&');
  const locale =
    requested(parts) ||
    supported(r.variables.cookie_cw_locale) ||
    accepted(r.headersIn['Accept-Language']) ||
    DEFAULT_LOCALE;
  const query = parts.filter((part) => part !== '' && !isLang(part)).join('&');
  return '/' + locale + path + (query === '' ? '' : '?' + query);
}

export default { target };
