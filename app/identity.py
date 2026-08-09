def normalize_email(value: str) -> str:
    if not isinstance(value, str):
        raise ValueError("email must be a string")

    normalized = value.strip().casefold()
    if not normalized:
        raise ValueError("email is required")

    return normalized
