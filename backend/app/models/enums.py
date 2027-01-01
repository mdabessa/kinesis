"""Domain string enums stored portably as VARCHAR columns."""

from enum import StrEnum


class MeasurementType(StrEnum):
    """How an exercise set is primarily measured."""

    REPS = "reps"
    HOLD_SECONDS = "hold_seconds"
    DURATION_SECONDS = "duration_seconds"
    REPS_UNILATERAL = "reps_unilateral"
    HOLD_UNILATERAL = "hold_unilateral"


class ExerciseOrigin(StrEnum):
    """Provenance of an exercise definition."""

    SYSTEM = "system"
    IMPORTED_PLACEHOLDER = "imported_placeholder"
    USER_CUSTOM = "user_custom"


class MediaType(StrEnum):
    """Type of media attached to an exercise."""

    SVG_ANIMATION = "svg_animation"
    LOTTIE = "lottie"
    STATIC_IMAGE = "static_image"
    VIDEO_LOOP = "video_loop"
    YOUTUBE_REF = "youtube_ref"


class RelationType(StrEnum):
    """Directed relationship between two exercise nodes."""

    PROGRESSION = "progression"
    REGRESSION = "regression"
    VARIATION = "variation"
    PREREQUISITE = "prerequisite"


class WorkoutSection(StrEnum):
    """Logical section within a routine or workout session."""

    WARMUP = "warmup"
    MAIN = "main"
    COOLDOWN = "cooldown"


class AuthMode(StrEnum):
    """Authentication strategy for resolving the active user."""

    SINGLE_USER = "single_user"
    CLOUDFLARE_ACCESS = "cloudflare_access"
    OIDC_PROXY = "oidc_proxy"
    OIDC = "oidc"
