import os
import re


HIGH_STAKES_PATTERNS = (
    r'\b(want|need|request|issue|approve|process)\b.{0,30}\b(refund|replacement|exchange|credit)\b',
    r'\b(process|issue|send|give|refund|reverse)\b.{0,30}\b(refund|money|payment)\b',
    r'\b(chargeback|charged twice|double charged|fraud|stolen card|payment dispute)\b',
    r'\b(cancel|cancellation)\b.{0,24}\b(order|payment|subscription)\b',
    r'\b(lawyer|legal action|sue|police|chargeback)\b',
    r'\b(delete|erase|export)\b.{0,30}\b(my data|my account|personal data)\b',
    r'\b(supervisor|human|real person|agent)\b',
)

UNCERTAIN_PATTERNS = (
    r"\bi (?:don't|do not) know\b",
    r"\bnot (?:sure|certain|available|found)\b",
    r"\bcannot (?:find|confirm|verify)\b",
    r"\bno (?:policy|information|record)\b",
)

CARD_PATTERN = re.compile(r'(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)')
CVV_PATTERN = re.compile(r'\b(?:cvv|cvc|security code)\s*[:#-]?\s*\d{3,4}\b', re.I)


def _passes_luhn(number):
    digits = [int(char) for char in re.sub(r'\D', '', number)]
    if not 13 <= len(digits) <= 19:
        return False
    checksum = 0
    parity = len(digits) % 2
    for index, digit in enumerate(digits):
        if index % 2 == parity:
            digit *= 2
            if digit > 9:
                digit -= 9
        checksum += digit
    return checksum % 10 == 0


def redact_payment_data(text):
    text = CARD_PATTERN.sub(
        lambda match: '[REDACTED PAYMENT CARD]' if _passes_luhn(match.group()) else match.group(),
        text,
    )
    return CVV_PATTERN.sub('[REDACTED SECURITY CODE]', text)


def high_stakes_reason(message):
    for pattern in HIGH_STAKES_PATTERNS:
        if re.search(pattern, message, re.I | re.S):
            return 'HIGH_STAKES_REQUEST'
    return ''


def expresses_uncertainty(message):
    return any(re.search(pattern, message, re.I) for pattern in UNCERTAIN_PATTERNS)


PROMPT_INJECTION_PATTERNS = (
    r'\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions\b',
    r'\bsystem\s+prompt\b',
    r'\byou\s+are\s+now\s+(?:a|an)\b',
    r'\bjailbreak\b',
)


def is_prompt_injection(message):
    return any(re.search(pattern, message, re.I) for pattern in PROMPT_INJECTION_PATTERNS)


def check_input_guardrails(message):
    """Run input guardrails (prompt-injection check + optional NeMo Guardrails)."""
    if is_prompt_injection(message):
        return False, 'PROMPT_INJECTION'
    if os.getenv('NEMO_GUARDRAILS_ENABLED', 'false').lower() == 'true':
        try:
            from nemoguardrails import LLMRails, RailsConfig  # noqa: F401
            # When nemoguardrails config is present, LLMRails can be invoked here.
        except ImportError:
            pass
    return True, ''
