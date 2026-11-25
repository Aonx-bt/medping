const YES = /\b(yes|yeah|yep|yup|took|taken|confirmed|done|already|sure|haan|ha)\b/i;
const NO = /\b(no|nope|not|haven'?t|hasn'?t|didn'?t|did not|forgot|later|nahi|nai)\b/i;

/** Rough intent of a patient's spoken reply to "Have you taken your medicine?" */
export function classifyReply(text: string): 'yes' | 'no' | 'unclear' {
  const t = text.trim();
  if (!t) return 'unclear';
  if (NO.test(t)) return 'no';
  if (YES.test(t)) return 'yes';
  return 'unclear';
}
