from enum import Enum


class RiskLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


def calculate_evidence_score(confidence_score: float | None) -> RiskLevel:
    if confidence_score is None:
        return RiskLevel.MEDIUM

    if confidence_score >= 90:
        return RiskLevel.LOW

    if confidence_score >= 70:
        return RiskLevel.MEDIUM

    if confidence_score >= 50:
        return RiskLevel.HIGH

    return RiskLevel.CRITICAL


def requires_review(confidence_score: float | None) -> bool:
    risk_level = calculate_evidence_score(confidence_score)

    return risk_level in {
        RiskLevel.HIGH,
        RiskLevel.CRITICAL,
    }
