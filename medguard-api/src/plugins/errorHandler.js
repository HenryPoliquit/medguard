import fp from 'fastify-plugin';

// Words a reader can act on; a field not listed keeps the validator's words, which the MCP relays
// to a model.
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

// NUL byte in text (22021), number too large for its column (22003): the request's fault, not a
// 500.
const BAD_INPUT = new Set(['22021', '22003']);

const fieldOf = ({ instancePath, params }) => instancePath.split('/')[1] || params?.missingProperty;

// Logs, then returns { success: false, error }; a 4xx keeps its message, anything else is a generic
// 500.
export default fp(async function errorHandler(fastify) {
  fastify.setErrorHandler((err, request, reply) => {
    if (BAD_INPUT.has(err.code)) {
      request.log.info({ err }, 'request refused');
      return reply.code(400).send({ success: false, error: 'That request holds a character or a number MedGuard cannot read.' });
    }
    const field = err.validation && fieldOf(err.validation[0]);
    const words = FIELD_WORDS[field];
    const status = words ? 400 : err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    // A refusal logs as info so real failures are not buried.
    if (status >= 500) request.log.error({ err }, 'request failed');
    else request.log.info({ err }, 'request refused');
    if (words) return reply.code(400).send({ success: false, error: words, fields: { [field]: words } });
    const fields = status < 500 && err.fields ? { fields: err.fields } : {};
    reply.code(status).send({
      success: false,
      error: status === 500 ? 'Internal Server Error' : err.message,
      ...fields,
    });
  });
});
