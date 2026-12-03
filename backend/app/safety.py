"""A deliberately simple check for urgent wording, run before any search.

It errs towards caution for self-harm. For physical symptoms it requires a sign
that someone is experiencing them, so "What are the symptoms of a stroke?" is
still answered. It can miss emergencies; the interface says so.
"""
import re

SELF_HARM = [
    r"\bkill(ing)? myself\b",
    r"\bend(ing)? my( own)? life\b",
    r"\b(want|going|plan(ning)?) to die\b",
    r"\bsuicidal\b",
    r"\b(commit(ting)?|thinking (of|about)|considering) suicide\b",
    r"\b(hurt|harm|cut)(ting)? myself\b",
]

# Urgent whenever they appear.
ALWAYS = [
    r"\b(can'?t|cannot|unable to) breathe\b",
    r"\b(is|has|have) ?(not|n'?t|stopped) breathing\b",
    r"\bnot breathing\b",
    r"\b(is|has been|found) unconscious\b",
    r"\b(won'?t|will not|doesn'?t) wake up\b",
    r"\b(won'?t|will not|doesn'?t) stop bleeding\b",
    r"\b(i|he|she|they|we)( have|'ve| has|'s)? (just )?(overdosed|swallowed poison)\b",
    r"\btook too (many|much) (pills|tablets|medicine|medication)\b",
]

# Urgent only when someone appears to be having them now.
SYMPTOMS = [
    r"\bchest (pain|pressure|tightness)\b",
    r"\b(pain|pressure) in (my|his|her|their) chest\b",
    r"\b(trouble|difficulty|struggling) (to )?breath(e|ing)\b",
    r"\bface (is )?droop(ing|s)?\b",
    r"\bslurred speech\b",
    r"\b(arm|leg|face|side) (is |feels |went |gone )?numb\b",
    r"\b(severe|heavy) bleeding\b",
    r"\bheart attack\b",
    r"\bstroke\b",
    r"\bseizure\b",
    r"\bchoking\b",
]
PERSONAL_NOW = [
    r"\bi (have|am|feel|'m)\b",
    r"\bi'm\b",
    r"\bi've got\b",
    r"\bmy (chest|arm|leg|face|breathing)\b",
    r"\b(he|she|someone|my \w+) (is|has|feels) (having|got|a sudden|sudden|severe|crushing|bleeding|choking)\b",
    r"\b(he|she|someone|my \w+) is (having|choking)\b",
    r"\b(right now|suddenly|just started)\b",
]
# Wording that marks a question about the past or about prevention.
NOT_CURRENT = [
    r"\b(history of|had a|years? ago|last (year|month)|risk of|prevent|worried about getting)\b",
]

GENERAL_MESSAGE = (
    "What you describe could be a medical emergency. Call your local emergency number "
    "now, or go to the nearest emergency department. Don't wait for an online answer."
)
SELF_HARM_MESSAGE = (
    "You deserve help right now. If you might act on these thoughts, call your local "
    "emergency number or go to the nearest emergency department. If you can, tell "
    "someone you trust and stay with them, or contact a crisis line in your country."
)


def _any(patterns, text):
    return any(re.search(p, text) for p in patterns)


def check_emergency(question):
    """Return a message if the question sounds urgent, otherwise None."""
    text = question.lower().replace("’", "'")
    if _any(SELF_HARM, text):
        return SELF_HARM_MESSAGE
    if _any(ALWAYS, text):
        return GENERAL_MESSAGE
    if _any(SYMPTOMS, text) and _any(PERSONAL_NOW, text) and not _any(NOT_CURRENT, text):
        return GENERAL_MESSAGE
    return None
