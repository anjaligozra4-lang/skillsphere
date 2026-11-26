"""Lightweight language and intent analysis used to ground chatbot replies.

The language detector is deliberately best-effort. Gemini remains responsible for
natural-language understanding and response generation; these labels are metadata
and response-language hints, not a replacement answer engine.
"""

from __future__ import annotations

import re
import unicodedata


_SLANG_NORMALIZATIONS = {
    "pls": "please",
    "plz": "please",
    "btw": "by the way",
    "idk": "i do not know",
    "asap": "as soon as possible",
    "nhi": "nahi",
    "nai": "nahi",
    "ni": "nahi",
    "krdo": "kar do",
    "btao": "batao",
    "bta": "batao",
}


def normalize_chat_text(text: str) -> str:
    """Normalize Unicode, casing, whitespace, and common chat abbreviations."""
    normalized = unicodedata.normalize("NFKC", text or "").casefold()
    normalized = re.sub(r"\s+", " ", normalized).strip()
    words = re.findall(r"[\w']+|[^\w\s]", normalized, flags=re.UNICODE)
    words = [_SLANG_NORMALIZATIONS.get(word, word) for word in words]
    return re.sub(r"\s+", " ", " ".join(words)).strip()


_PUNJABI_ROMAN = {
    "menu", "mainu", "chahidi", "chahida", "kivein", "kiven", "dasso",
    "das", "haiga", "naukri", "karni", "karda", "kardi", "tuhada",
}
_HINDI_ROMAN = {
    "mujhe", "mera", "meri", "kaise", "karo", "karu", "karna", "batao",
    "bhai", "yaar", "chahiye", "nahi", "kya", "hai", "hain", "kripya",
    "naukri", "madad", "samjhao", "btao", "main", "hoon", "ho",
}


def detect_language(text: str) -> str:
    """Return a practical language label for common SkillSphere user languages."""
    raw = unicodedata.normalize("NFKC", text or "")
    counts: dict[str, int] = {}
    for char in raw:
        if char.isspace() or unicodedata.category(char)[0] in {"P", "N", "S"}:
            continue
        name = unicodedata.name(char, "")
        for marker, label in (
            ("DEVANAGARI", "Hindi"),
            ("GURMUKHI", "Punjabi"),
            ("BENGALI", "Bengali"),
            ("TAMIL", "Tamil"),
            ("TELUGU", "Telugu"),
            ("GUJARATI", "Gujarati"),
            ("ARABIC", "Arabic"),
            ("CYRILLIC", "Russian"),
        ):
            if marker in name:
                counts[label] = counts.get(label, 0) + 1
                break
        else:
            if "LATIN" in name:
                counts["English"] = counts.get("English", 0) + 1

    script_languages = sorted(counts.items(), key=lambda item: item[1], reverse=True)
    if script_languages:
        dominant, dominant_count = script_languages[0]
        if dominant == "English":
            words = set(re.findall(r"[a-z]+", raw.casefold()))
            if words & _PUNJABI_ROMAN:
                if words & {"menu", "mainu", "chahidi", "chahida", "kivein", "kiven", "dasso", "haiga"}:
                    return "Hinglish" if words & {"mujhe", "kaise", "chahiye"} else "Punjabi (Roman)"
                return "Hinglish"
            if words & _HINDI_ROMAN:
                return "Hinglish"
            return "English" if len(script_languages) == 1 else "Mixed"
        latin_count = counts.get("English", 0)
        if latin_count and latin_count >= max(3, dominant_count // 2):
            return "Mixed"
        return dominant if len(script_languages) == 1 else "Mixed"

    return "Other"


_INTENT_PHRASES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("login", ("login", "log in", "sign in", "password", "otp", "cannot access", "login problem", "nahi ho raha", "nahi ho rha", "ni ho reha")),
    ("technical_support", ("not working", "does not work", "doesn't work", "unable", "failed", "error", "problem", "issue", "i have a problem", "i need support", "report a bug", "my application is not working", "nahi chal", "kaam nahi", "nhi ho raha", "ni ho reha")),
    ("registration", ("register", "registration", "sign up", "create account", "new account", "signup", "account banao")),
    ("account", ("account", "delete account", "manage account", "my account", "khata")),
    ("resume", ("resume", "résumé", "cv", "upload", "ocr")),
    ("profile", ("profile", "headline", "contact details", "update my details", "meri profile", "apni profile")),
    ("skills", ("skill", "skills", "skill match", "matching score", "kaushal")),
    ("job_application", ("application status", "my application", "apply for", "apply to", "job application", "application track", "meri application", "application check")),
    ("job_search", ("find a job", "find jobs", "search jobs", "look for jobs", "job chahiye", "naukri chahiye", "naukri chahidi", "menu naukri", "naukri kaise", "open positions", "vacancies", "ਨੌਕਰੀ ਚਾਹੀਦੀ")),
    ("jobs", ("job", "jobs", "position", "vacancy", "naukri", "rozgar")),
    ("recruiter", ("recruiter", "hiring", "hire", "applicant", "post a job", "job posting", "candidate pipeline")),
    ("candidate", ("candidate", "job seeker", "jobseeker", "job seeker dashboard")),
    ("dashboard", ("dashboard", "workspace", "where can i manage", "manage my account")),
    ("platform_features", ("skillsphere", "platform", "feature", "assessment", "interview", "notification", "email")),
    ("thanks", ("thank you", "thanks", "thx", "shukriya", "dhanwaad")),
    ("goodbye", ("goodbye", "bye", "see you", "alvida")),
    ("greeting", ("hello", "hi", "hey", "good morning", "good evening", "sat sri akaal", "namaste", "salam")),
    ("help", ("help", "support", "contact support", "please guide", "kya karu", "kya karoon", "batao", "samjha do", "madad", "help me")),
)


def classify_intent(message: str, recent_user_messages: list[str] | None = None) -> tuple[str, float]:
    """Return a conservative intent label and confidence without generating a reply."""
    normalized = normalize_chat_text(message)
    padded = f" {normalized} "
    for intent, phrases in _INTENT_PHRASES:
        if any(f" {normalize_chat_text(phrase)} " in padded for phrase in phrases):
            # Specific multiword phrases are more reliable than generic single words.
            confidence = 0.94 if any(" " in phrase for phrase in phrases if f" {normalize_chat_text(phrase)} " in padded) else 0.78
            return intent, confidence

    follow_up_tokens = {"it", "that", "this", "where", "there", "how", "which", "us", "ye", "kahan", "kithe"}
    tokens = set(normalized.split())
    if len(tokens) <= 5 and tokens & follow_up_tokens:
        for prior in reversed(recent_user_messages or []):
            prior_intent, prior_confidence = classify_intent(prior)
            if prior_intent != "unknown":
                return prior_intent, min(0.72, prior_confidence - 0.15)

    return "unknown", 0.25


def analyze_chat_message(message: str, recent_user_messages: list[str] | None = None) -> dict[str, str | float]:
    intent, confidence = classify_intent(message, recent_user_messages)
    return {
        "detected_language": detect_language(message),
        "detected_intent": intent,
        "confidence": confidence,
    }
