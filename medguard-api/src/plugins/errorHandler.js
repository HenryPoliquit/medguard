import fp from 'fastify-plugin';

// What a refused form field says, whichever rule it broke. A reader can act on these; the
// validator's own words ("body/licenceNo must NOT have more than 20 characters") reached the page
// until 2026-11-03. A field with none here is on no form and keeps the validator's words, which
// are what the MCP relays to a model.
const FIELD_WORDS = {
  fullName: 'Enter your name as it is on your licence, in 120 characters or fewer.',
  licenceNo: 'Enter your PRC licence number. It has digits, and no more than 20 characters.',
  institution: 'Keep your workplace to 160 characters or fewer.',
  profession: 'Choose your profession.',
  message: 'Write your question, in 2,000 characters or fewer.',
  text: 'Paste the prescription, in 4,000 characters or fewer.',
  reason: 'Keep the reason to 200 characters or fewer.',
  credit: 'Say who took the photo, or where it is from and its licence, in 3 to 200 characters.',
  confirmed: "Tick the box to confirm you took this photo and it shows no patient's details.",
  domain: 'Enter a domain such as hospital.ph: letters, digits and hyphens, with a dot.',
  note: 'Keep the note to 200 characters or fewer.',
};

// What a schema lets through and the database cannot hold: a NUL byte in text (22021), a number
// too large for its column (22003). The request was at fault, so it is not a 500.
const BAD_INPUT = new Set(['22021', '22003']);

const fieldOf = ({ instancePath, params }) => instancePath.split('/')[1] || params?.missingProperty;

// One error handler for the whole API. Logs the error, then returns the standard
// { success: false, error } envelope. 4xx status codes (schema validation, rate
// limit, explicit aborts) are preserved with their own message; anything else is
// a 500 with a generic message so internals never leak. Replaces the identical
// try/catch that used to be copy-pasted into every route handler.
export default fp(async function errorHandler(fastify) {
  fastify.setErrorHandler((err, request, reply) => {
    if (BAD_INPUT.has(err.code)) {
      request.log.info({ err }, 'request refused');
      return reply.code(400).send({ success: false, error: 'That request holds a character or a number MedGuard cannot read.' });
    }
    const field = err.validation && fieldOf(err.validation[0]);
    const words = FIELD_WORDS[field];
    const status = words ? 400 : err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    // A refusal is the request's fault and is logged as info, so a real failure is not buried among them.
    if (status >= 500) request.log.error({ err }, 'request failed');
    else request.log.info({ err }, 'request refused');
    if (words) return reply.code(400).send({ success: false, error: words, fields: { [field]: words } });
    // A service's refusal can name its field too (src/services/admin.js, the domains).
    const fields = status < 500 && err.fields ? { fields: err.fields } : {};
    reply.code(status).send({
      success: false,
      error: status === 500 ? 'Internal Server Error' : err.message,
      ...fields,
    });
  });
});
