#!/usr/bin/env python3
"""Generate minimalist offline SVG pose illustrations and CC0-1.0 static fallbacks.

Produces:
  - frontend/public/media/poses/<pose-id>.svg (57 two-phase animated & isometric poses)
  - frontend/public/media/fallbacks/<family>.svg (8 static public-domain fallback SVGs)

Optionally updates backend/data/seed_catalog.json media arrays with --update-catalog.
All generated artwork is original Kinesis vector art dedicated under CC0-1.0.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from xml.sax.saxutils import escape

REPO_ROOT = Path(__file__).resolve().parents[1]
POSES_DIR = REPO_ROOT / "frontend" / "public" / "media" / "poses"
FALLBACKS_DIR = REPO_ROOT / "frontend" / "public" / "media" / "fallbacks"
CATALOG_PATH = REPO_ROOT / "backend" / "data" / "seed_catalog.json"

# Design System tokens (docs/DESIGN_SYSTEM.md)
BG_COLOR = "#111317"
GRID_COLOR = "#1F2329"
LINE_MUTED = "#333A45"
APPARATUS_COLOR = "#7A8699"
INK_PRIMARY = "#F1F5F9"
INK_BACK = "#94A3B8"
ACCENT_CYAN = "#22D3EE"
ACCENT_SKY = "#7BD0FF"

Point = tuple[float, float]


@dataclass(frozen=True)
class Figure:
    """Articulated minimalist athletic silhouette defined by anatomical joints."""

    head: Point
    shoulder: Point
    hip: Point
    # Front-side arm & leg: [shoulder/hip, elbow/knee, hand/foot]
    arm_front: tuple[Point, Point, Point]
    leg_front: tuple[Point, Point, Point]
    # Optional back-side arm & leg for depth / bilateral / front-facing views
    arm_back: tuple[Point, Point, Point] | None = None
    leg_back: tuple[Point, Point, Point] | None = None
    # Active joint markers rendered in Electric Cyan
    active_joints: tuple[Point, ...] = ()
    # Optional curved spine control point (quadratic Bezier from shoulder to hip)
    spine_ctrl: Point | None = None


@dataclass(frozen=True)
class PoseSpec:
    """Definition of a minimalist calisthenics pose illustration."""

    pose_id: str
    title: str
    description: str
    apparatus: str  # floor | wall | bench | bar | low_bar | pbars | parallettes | rings | rope | box
    phase_a: Figure
    phase_b: Figure | None = None  # None => isometric hold / static alignment pose
    motion_arc: str | None = None  # Optional SVG path `d` showing movement trajectory
    axis_line: tuple[Point, Point] | None = None  # Optional dashed alignment guide
    extra_svg: str = ""


def _poly(points: tuple[Point, ...]) -> str:
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in points)


def _render_apparatus(kind: str) -> str:
    parts: list[str] = []
    # Subtle technical horizon / ground line for grounded movements
    if kind in {"floor", "wall", "bench", "parallettes", "rope", "box", "low_bar", "pbars"}:
        parts.append(
            f'<line x1="20" y1="154" x2="300" y2="154" stroke="{LINE_MUTED}" stroke-width="2" stroke-linecap="round"/>'
        )
    if kind == "wall":
        parts.append(
            f'<rect x="252" y="18" width="10" height="136" rx="2" fill="{GRID_COLOR}" stroke="{APPARATUS_COLOR}" stroke-width="1.5"/>'
        )
    elif kind == "bench":
        parts.append(
            f'<rect x="206" y="114" width="66" height="10" rx="3" fill="{GRID_COLOR}" stroke="{APPARATUS_COLOR}" stroke-width="2"/>'
            f'<line x1="216" y1="124" x2="216" y2="154" stroke="{APPARATUS_COLOR}" stroke-width="2.5" stroke-linecap="round"/>'
            f'<line x1="262" y1="124" x2="262" y2="154" stroke="{APPARATUS_COLOR}" stroke-width="2.5" stroke-linecap="round"/>'
        )
    elif kind == "box":
        parts.append(
            f'<rect x="218" y="124" width="54" height="30" rx="3" fill="{GRID_COLOR}" stroke="{APPARATUS_COLOR}" stroke-width="2"/>'
        )
    elif kind == "bar":
        parts.append(
            f'<line x1="76" y1="26" x2="244" y2="26" stroke="{APPARATUS_COLOR}" stroke-width="4" stroke-linecap="round"/>'
            f'<line x1="92" y1="14" x2="92" y2="26" stroke="{LINE_MUTED}" stroke-width="2.5"/>'
            f'<line x1="228" y1="14" x2="228" y2="26" stroke="{LINE_MUTED}" stroke-width="2.5"/>'
        )
    elif kind == "low_bar":
        parts.append(
            f'<line x1="88" y1="86" x2="222" y2="86" stroke="{APPARATUS_COLOR}" stroke-width="3.5" stroke-linecap="round"/>'
            f'<line x1="96" y1="86" x2="96" y2="154" stroke="{LINE_MUTED}" stroke-width="2.5"/>'
            f'<line x1="214" y1="86" x2="214" y2="154" stroke="{LINE_MUTED}" stroke-width="2.5"/>'
        )
    elif kind == "pbars":
        parts.append(
            f'<line x1="108" y1="92" x2="212" y2="92" stroke="{APPARATUS_COLOR}" stroke-width="3.5" stroke-linecap="round"/>'
            f'<line x1="118" y1="92" x2="118" y2="154" stroke="{LINE_MUTED}" stroke-width="2.5"/>'
            f'<line x1="202" y1="92" x2="202" y2="154" stroke="{LINE_MUTED}" stroke-width="2.5"/>'
        )
    elif kind == "parallettes":
        parts.append(
            f'<path d="M126 154 V136 H194 V154" fill="none" stroke="{APPARATUS_COLOR}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<line x1="120" y1="154" x2="132" y2="154" stroke="{APPARATUS_COLOR}" stroke-width="2.5" stroke-linecap="round"/>'
            f'<line x1="188" y1="154" x2="200" y2="154" stroke="{APPARATUS_COLOR}" stroke-width="2.5" stroke-linecap="round"/>'
        )
    elif kind == "rings":
        parts.append(
            f'<line x1="132" y1="12" x2="132" y2="82" stroke="{LINE_MUTED}" stroke-width="2"/>'
            f'<line x1="188" y1="12" x2="188" y2="82" stroke="{LINE_MUTED}" stroke-width="2"/>'
            f'<circle cx="132" cy="90" r="8" fill="none" stroke="{APPARATUS_COLOR}" stroke-width="2.5"/>'
            f'<circle cx="188" cy="90" r="8" fill="none" stroke="{APPARATUS_COLOR}" stroke-width="2.5"/>'
        )
    elif kind == "rope":
        parts.append(
            f'<path d="M116 102 C100 162, 220 162, 204 102" fill="none" stroke="{ACCENT_SKY}" stroke-width="1.8" stroke-dasharray="4 3" opacity="0.65"/>'
        )
    return "\n  ".join(parts)


def _render_figure(fig: Figure, *, cls: str, show_joints: bool = True, pulse: bool = False) -> str:
    lines: list[str] = [f'<g class="{cls}">']
    # Back limbs first for clean depth layering
    if fig.leg_back is not None:
        lines.append(
            f'  <polyline points="{_poly(fig.leg_back)}" fill="none" stroke="{INK_BACK}" '
            f'stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>'
        )
    if fig.arm_back is not None:
        lines.append(
            f'  <polyline points="{_poly(fig.arm_back)}" fill="none" stroke="{INK_BACK}" '
            f'stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>'
        )

    # Spine / torso
    if fig.spine_ctrl is not None:
        sx, sy = fig.shoulder
        cx, cy = fig.spine_ctrl
        hx, hy = fig.hip
        lines.append(
            f'  <path d="M {sx:.1f} {sy:.1f} Q {cx:.1f} {cy:.1f} {hx:.1f} {hy:.1f}" '
            f'fill="none" stroke="{INK_PRIMARY}" stroke-width="6.5" stroke-linecap="round"/>'
        )
    else:
        lines.append(
            f'  <line x1="{fig.shoulder[0]:.1f}" y1="{fig.shoulder[1]:.1f}" '
            f'x2="{fig.hip[0]:.1f}" y2="{fig.hip[1]:.1f}" '
            f'stroke="{INK_PRIMARY}" stroke-width="6.5" stroke-linecap="round"/>'
        )

    # Front limbs
    lines.append(
        f'  <polyline points="{_poly(fig.leg_front)}" fill="none" stroke="{INK_PRIMARY}" '
        f'stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>'
    )
    lines.append(
        f'  <polyline points="{_poly(fig.arm_front)}" fill="none" stroke="{INK_PRIMARY}" '
        f'stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>'
    )

    # Head
    lines.append(
        f'  <circle cx="{fig.head[0]:.1f}" cy="{fig.head[1]:.1f}" r="8.2" fill="{INK_PRIMARY}"/>'
    )

    # Active joint markers in Electric Cyan
    if show_joints:
        for jx, jy in fig.active_joints:
            if pulse:
                lines.append(
                    f'  <circle class="hold-pulse" cx="{jx:.1f}" cy="{jy:.1f}" r="7.5" '
                    f'fill="none" stroke="{ACCENT_CYAN}" stroke-width="1.6"/>'
                )
            lines.append(
                f'  <circle cx="{jx:.1f}" cy="{jy:.1f}" r="3.2" fill="{ACCENT_CYAN}" '
                f'stroke="{BG_COLOR}" stroke-width="1.2"/>'
            )

    lines.append("</g>")
    return "\n  ".join(lines)


def render_pose_svg(spec: PoseSpec) -> str:
    """Render an animated (or isometric hold) minimalist SVG pose illustration."""
    is_dynamic = spec.phase_b is not None

    if is_dynamic:
        style_block = """<style>
    .phase-a { animation: kinesisPhaseA 2.8s ease-in-out infinite; }
    .phase-b { animation: kinesisPhaseB 2.8s ease-in-out infinite; }
    .motion-guide { stroke-dasharray: 4 3; opacity: 0.72; }
    @keyframes kinesisPhaseA {
      0%, 38%, 100% { opacity: 1; }
      50%, 88% { opacity: 0.18; }
    }
    @keyframes kinesisPhaseB {
      0%, 38%, 100% { opacity: 0.18; }
      50%, 88% { opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .phase-a { animation: none; opacity: 0.24; }
      .phase-b { animation: none; opacity: 1; }
    }
  </style>"""
    else:
        style_block = """<style>
    .hold-pulse { transform-box: fill-box; transform-origin: center; animation: kinesisHoldPulse 2.4s ease-in-out infinite; }
    @keyframes kinesisHoldPulse {
      0%, 100% { opacity: 0.25; transform: scale(0.88); }
      50% { opacity: 0.85; transform: scale(1.18); }
    }
    @media (prefers-reduced-motion: reduce) {
      .hold-pulse { animation: none; opacity: 0.5; transform: none; }
    }
  </style>"""

    extras: list[str] = []
    if spec.axis_line is not None:
        (x1, y1), (x2, y2) = spec.axis_line
        extras.append(
            f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" '
            f'stroke="{ACCENT_SKY}" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.55"/>'
        )
    if spec.motion_arc:
        extras.append(
            f'<path class="motion-guide" d="{spec.motion_arc}" fill="none" '
            f'stroke="{ACCENT_CYAN}" stroke-width="1.8" stroke-linecap="round"/>'
        )
    if spec.extra_svg:
        extras.append(spec.extra_svg)

    figures_svg: list[str] = []
    if is_dynamic and spec.phase_b is not None:
        figures_svg.append(_render_figure(spec.phase_a, cls="phase-a", show_joints=True))
        figures_svg.append(_render_figure(spec.phase_b, cls="phase-b", show_joints=True))
    else:
        figures_svg.append(_render_figure(spec.phase_a, cls="pose-hold", show_joints=True, pulse=True))

    title = escape(spec.title)
    desc = escape(spec.description)

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" role="img" aria-label="{title}">
  <title>{title}</title>
  <desc>{desc}</desc>
  <metadata>License: CC0-1.0 Public Domain Dedication | Attribution: Kinesis Minimalist Pose Illustration</metadata>
  {style_block}
  <rect width="320" height="180" fill="{BG_COLOR}"/>
  <line x1="20" y1="45" x2="300" y2="45" stroke="{GRID_COLOR}" stroke-width="1"/>
  <line x1="20" y1="90" x2="300" y2="90" stroke="{GRID_COLOR}" stroke-width="1"/>
  <line x1="20" y1="135" x2="300" y2="135" stroke="{GRID_COLOR}" stroke-width="1"/>
  {_render_apparatus(spec.apparatus)}
  {" ".join(extras)}
  {" ".join(figures_svg)}
</svg>
"""


def render_static_fallback_svg(
    family_key: str,
    title: str,
    description: str,
    apparatus: str,
    figure: Figure,
) -> str:
    """Render a 100% static public-domain (CC0-1.0) fallback illustration."""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" role="img" aria-label="{escape(title)}">
  <title>{escape(title)}</title>
  <desc>{escape(description)}</desc>
  <metadata>License: CC0-1.0 Public Domain Dedication | Attribution: Kinesis Public Domain Static Fallback ({escape(family_key)})</metadata>
  <rect width="320" height="180" fill="{BG_COLOR}"/>
  <line x1="20" y1="45" x2="300" y2="45" stroke="{GRID_COLOR}" stroke-width="1"/>
  <line x1="20" y1="90" x2="300" y2="90" stroke="{GRID_COLOR}" stroke-width="1"/>
  <line x1="20" y1="135" x2="300" y2="135" stroke="{GRID_COLOR}" stroke-width="1"/>
  {_render_apparatus(apparatus)}
  {_render_figure(figure, cls="static-fallback", show_joints=True, pulse=False)}
</svg>
"""


# ---------------------------------------------------------------------------
# 57 Distinct Calisthenics Pose Archetypes
# ---------------------------------------------------------------------------

POSES: list[PoseSpec] = [
    # ==================== PUSH (13) ====================
    PoseSpec(
        pose_id="pushup-wall",
        title="Wall Push-up Pose",
        description="Incline pressing against a wall with straight body alignment.",
        apparatus="wall",
        phase_a=Figure(
            head=(186, 56),
            shoulder=(188, 72),
            hip=(166, 112),
            arm_front=((188, 72), (220, 72), (250, 72)),
            leg_front=((166, 112), (156, 134), (148, 152)),
            active_joints=((188, 72), (250, 72)),
        ),
        phase_b=Figure(
            head=(218, 56),
            shoulder=(214, 72),
            hip=(182, 114),
            arm_front=((214, 72), (228, 86), (250, 72)),
            leg_front=((182, 114), (165, 134), (148, 152)),
            active_joints=((214, 72), (228, 86)),
        ),
        motion_arc="M 192 50 L 216 50",
    ),
    PoseSpec(
        pose_id="pushup-incline",
        title="Incline Push-up Pose",
        description="Hands-elevated press on a bench with hollow body alignment.",
        apparatus="bench",
        phase_a=Figure(
            head=(206, 66),
            shoulder=(198, 78),
            hip=(146, 114),
            arm_front=((198, 78), (210, 96), (220, 113)),
            leg_front=((146, 114), (118, 133), (92, 152)),
            active_joints=((198, 78), (220, 113)),
        ),
        phase_b=Figure(
            head=(216, 86),
            shoulder=(206, 98),
            hip=(148, 126),
            arm_front=((206, 98), (196, 112), (220, 113)),
            leg_front=((148, 126), (120, 139), (92, 152)),
            active_joints=((206, 98), (196, 112)),
        ),
        motion_arc="M 228 74 L 228 96",
    ),
    PoseSpec(
        pose_id="pushup-floor",
        title="Floor Push-up Pose",
        description="Horizontal press on floor transitioning from top plank to chest-to-floor.",
        apparatus="floor",
        phase_a=Figure(
            head=(230, 86),
            shoulder=(214, 98),
            hip=(146, 124),
            arm_front=((214, 98), (216, 125), (218, 152)),
            leg_front=((146, 124), (112, 138), (78, 152)),
            active_joints=((214, 98), (218, 152)),
        ),
        phase_b=Figure(
            head=(234, 126),
            shoulder=(218, 134),
            hip=(148, 142),
            arm_front=((218, 134), (200, 132), (218, 152)),
            leg_front=((148, 142), (114, 147), (78, 152)),
            active_joints=((218, 134), (200, 132)),
        ),
        motion_arc="M 244 96 L 244 128",
    ),
    PoseSpec(
        pose_id="pushup-decline",
        title="Decline Push-up Pose",
        description="Feet-elevated push-up increasing upper chest and anterior deltoid load.",
        apparatus="box",
        phase_a=Figure(
            head=(104, 102),
            shoulder=(122, 112),
            hip=(186, 118),
            arm_front=((122, 112), (120, 132), (118, 152)),
            leg_front=((186, 118), (212, 121), (236, 123)),
            active_joints=((122, 112), (118, 152)),
        ),
        phase_b=Figure(
            head=(100, 134),
            shoulder=(118, 140),
            hip=(184, 132),
            arm_front=((118, 140), (136, 136), (118, 152)),
            leg_front=((184, 132), (210, 128), (236, 123)),
            active_joints=((118, 140), (136, 136)),
        ),
        motion_arc="M 92 106 L 92 136",
    ),
    PoseSpec(
        pose_id="pushup-archer",
        title="Archer / Unilateral Push-up Pose",
        description="Front-facing unilateral press shifting load onto one bent pressing arm.",
        apparatus="floor",
        phase_a=Figure(
            head=(160, 74),
            shoulder=(160, 90),
            hip=(160, 118),
            arm_front=((148, 90), (122, 120), (96, 152)),
            arm_back=((172, 90), (198, 120), (224, 152)),
            leg_front=((154, 118), (144, 136), (136, 152)),
            leg_back=((166, 118), (176, 136), (184, 152)),
            active_joints=((148, 90), (96, 152)),
        ),
        phase_b=Figure(
            head=(128, 110),
            shoulder=(128, 122),
            hip=(146, 132),
            arm_front=((120, 122), (102, 130), (110, 152)),
            arm_back=((136, 122), (186, 138), (232, 152)),
            leg_front=((142, 132), (136, 142), (132, 152)),
            leg_back=((152, 132), (168, 142), (184, 152)),
            active_joints=((120, 122), (102, 130)),
        ),
        motion_arc="M 156 68 Q 134 78 122 100",
    ),
    PoseSpec(
        pose_id="pushup-pseudo-planche",
        title="Pseudo Planche Push-up Pose",
        description="Forward-leaning push-up with shoulders protracted well past the wrists.",
        apparatus="floor",
        phase_a=Figure(
            head=(242, 92),
            shoulder=(224, 102),
            hip=(152, 124),
            arm_front=((224, 102), (206, 127), (188, 152)),
            leg_front=((152, 124), (116, 138), (82, 152)),
            active_joints=((224, 102), (188, 152)),
        ),
        phase_b=Figure(
            head=(248, 128),
            shoulder=(230, 136),
            hip=(154, 142),
            arm_front=((230, 136), (202, 142), (188, 152)),
            leg_front=((154, 142), (118, 147), (82, 152)),
            active_joints=((230, 136), (188, 152)),
        ),
        axis_line=((188, 72), (188, 154)),
        motion_arc="M 248 100 L 252 126",
    ),
    PoseSpec(
        pose_id="pushup-hindu",
        title="Hindu / Dive-Bomber Push-up Pose",
        description="Flowing downward pike sweeping low into an upward chest extension.",
        apparatus="floor",
        phase_a=Figure(
            head=(192, 102),
            shoulder=(184, 92),
            hip=(146, 56),
            arm_front=((184, 92), (204, 122), (222, 152)),
            leg_front=((146, 56), (120, 104), (96, 152)),
            active_joints=((146, 56), (184, 92)),
        ),
        phase_b=Figure(
            head=(224, 82),
            shoulder=(214, 98),
            hip=(166, 142),
            spine_ctrl=(194, 134),
            arm_front=((214, 98), (218, 125), (222, 152)),
            leg_front=((166, 142), (130, 148), (94, 152)),
            active_joints=((214, 98), (166, 142)),
        ),
        motion_arc="M 188 110 Q 214 140 232 94",
    ),
    PoseSpec(
        pose_id="pushup-pike",
        title="Pike Push-up Pose",
        description="Inverted V-shaped vertical press building overhead pushing strength.",
        apparatus="floor",
        phase_a=Figure(
            head=(196, 100),
            shoulder=(190, 90),
            hip=(152, 46),
            arm_front=((190, 90), (202, 120), (212, 152)),
            leg_front=((152, 46), (132, 100), (112, 152)),
            active_joints=((190, 90), (212, 152)),
        ),
        phase_b=Figure(
            head=(228, 140),
            shoulder=(210, 124),
            hip=(156, 54),
            arm_front=((210, 124), (194, 134), (212, 152)),
            leg_front=((156, 54), (134, 104), (112, 152)),
            active_joints=((210, 124), (194, 134)),
        ),
        motion_arc="M 204 102 Q 222 116 232 134",
    ),
    PoseSpec(
        pose_id="handstand-pushup",
        title="Wall Handstand Push-up Pose",
        description="Vertical inverted press along a wall from full lockout to head touch.",
        apparatus="wall",
        phase_a=Figure(
            head=(224, 124),
            shoulder=(224, 108),
            hip=(234, 68),
            arm_front=((224, 108), (222, 130), (220, 152)),
            leg_front=((234, 68), (242, 46), (248, 22)),
            active_joints=((224, 108), (220, 152)),
        ),
        phase_b=Figure(
            head=(222, 145),
            shoulder=(222, 130),
            hip=(234, 90),
            arm_front=((222, 130), (204, 138), (220, 152)),
            leg_front=((234, 90), (242, 66), (248, 42)),
            active_joints=((222, 130), (204, 138)),
        ),
        motion_arc="M 204 102 L 204 132",
    ),
    PoseSpec(
        pose_id="dip-bench",
        title="Bench Dip Pose",
        description="Triceps dip with hands behind on a bench and straight legs forward.",
        apparatus="bench",
        phase_a=Figure(
            head=(186, 62),
            shoulder=(192, 78),
            hip=(182, 118),
            arm_front=((192, 78), (204, 96), (212, 113)),
            leg_front=((182, 118), (138, 135), (96, 152)),
            active_joints=((192, 78), (204, 96)),
        ),
        phase_b=Figure(
            head=(184, 86),
            shoulder=(190, 102),
            hip=(180, 138),
            arm_front=((190, 102), (214, 96), (212, 113)),
            leg_front=((180, 138), (138, 145), (96, 152)),
            active_joints=((190, 102), (214, 96)),
        ),
        motion_arc="M 168 78 L 168 106",
    ),
    PoseSpec(
        pose_id="dip-parallel",
        title="Parallel Bar Dip Pose",
        description="Vertical dip on parallel bars from straight-arm support to deep shoulder extension.",
        apparatus="pbars",
        phase_a=Figure(
            head=(162, 34),
            shoulder=(160, 50),
            hip=(156, 92),
            arm_front=((160, 50), (160, 71), (160, 91)),
            leg_front=((156, 92), (156, 118), (150, 140)),
            active_joints=((160, 50), (160, 91)),
        ),
        phase_b=Figure(
            head=(174, 62),
            shoulder=(166, 78),
            hip=(146, 114),
            arm_front=((166, 78), (144, 86), (160, 91)),
            leg_front=((146, 114), (146, 134), (138, 148)),
            active_joints=((166, 78), (144, 86)),
        ),
        motion_arc="M 186 48 L 186 80",
    ),
    PoseSpec(
        pose_id="dip-bar",
        title="Single Bar Dip Pose",
        description="Straight bar dip lowering chest toward the top bar before pressing to lockout.",
        apparatus="low_bar",
        phase_a=Figure(
            head=(162, 28),
            shoulder=(158, 44),
            hip=(152, 84),
            arm_front=((158, 44), (156, 65), (156, 85)),
            leg_front=((152, 84), (152, 114), (148, 142)),
            active_joints=((158, 44), (156, 85)),
        ),
        phase_b=Figure(
            head=(176, 56),
            shoulder=(166, 72),
            hip=(146, 108),
            arm_front=((166, 72), (142, 76), (156, 85)),
            leg_front=((146, 108), (148, 130), (142, 148)),
            active_joints=((166, 72), (142, 76)),
        ),
        motion_arc="M 188 42 L 188 74",
    ),
    PoseSpec(
        pose_id="dip-rings",
        title="Ring Dip Pose",
        description="Unstable gymnastic ring dip stabilizing shoulders at support and bottom.",
        apparatus="rings",
        phase_a=Figure(
            head=(160, 34),
            shoulder=(160, 50),
            hip=(160, 92),
            arm_front=((150, 50), (138, 70), (132, 90)),
            arm_back=((170, 50), (182, 70), (188, 90)),
            leg_front=((155, 92), (154, 122), (152, 148)),
            leg_back=((165, 92), (166, 122), (168, 148)),
            active_joints=((150, 50), (170, 50)),
        ),
        phase_b=Figure(
            head=(160, 62),
            shoulder=(160, 78),
            hip=(160, 116),
            arm_front=((150, 78), (130, 72), (132, 90)),
            arm_back=((170, 78), (190, 72), (188, 90)),
            leg_front=((155, 116), (152, 136), (148, 152)),
            leg_back=((165, 116), (168, 136), (172, 152)),
            active_joints=((130, 72), (190, 72)),
        ),
        motion_arc="M 160 22 L 160 44",
    ),
    # ==================== PULL (8) ====================
    PoseSpec(
        pose_id="hang-bar",
        title="Bar Hang & Scapular Pull Pose",
        description="Overhead hang from pull-up bar with active scapular depression.",
        apparatus="bar",
        phase_a=Figure(
            head=(160, 64),
            shoulder=(160, 78),
            hip=(160, 120),
            arm_front=((148, 76), (142, 50), (138, 27)),
            arm_back=((172, 76), (178, 50), (182, 27)),
            leg_front=((155, 120), (155, 144), (155, 166)),
            leg_back=((165, 120), (165, 144), (165, 166)),
            active_joints=((148, 76), (172, 76)),
        ),
        axis_line=((160, 26), (160, 168)),
    ),
    PoseSpec(
        pose_id="hang-l-sit",
        title="L-Sit Active Hang Pose",
        description="Active bar hang holding straight legs horizontal at 90 degrees.",
        apparatus="bar",
        phase_a=Figure(
            head=(142, 62),
            shoulder=(144, 78),
            hip=(146, 118),
            arm_front=((144, 78), (148, 52), (152, 27)),
            leg_front=((146, 118), (186, 118), (226, 118)),
            active_joints=((144, 78), (146, 118)),
        ),
        axis_line=((146, 118), (236, 118)),
    ),
    PoseSpec(
        pose_id="pullup-bar",
        title="Pull-up / Chin-up Pose",
        description="Vertical bar pull from dead hang to chin clearly above the bar.",
        apparatus="bar",
        phase_a=Figure(
            head=(160, 66),
            shoulder=(160, 80),
            hip=(160, 120),
            arm_front=((148, 80), (142, 52), (138, 27)),
            arm_back=((172, 80), (178, 52), (182, 27)),
            leg_front=((155, 120), (154, 144), (153, 166)),
            leg_back=((165, 120), (166, 144), (167, 166)),
            active_joints=((148, 80), (172, 80)),
        ),
        phase_b=Figure(
            head=(160, 22),
            shoulder=(160, 40),
            hip=(160, 84),
            arm_front=((148, 40), (130, 52), (138, 27)),
            arm_back=((172, 40), (190, 52), (182, 27)),
            leg_front=((155, 84), (154, 114), (153, 142)),
            leg_back=((165, 84), (166, 114), (167, 142)),
            active_joints=((130, 52), (190, 52)),
        ),
        motion_arc="M 206 78 L 206 38",
    ),
    PoseSpec(
        pose_id="pullup-l-sit",
        title="L-Sit Pull-up Pose",
        description="Strict pull-up while maintaining legs locked horizontally in an L-sit.",
        apparatus="bar",
        phase_a=Figure(
            head=(140, 66),
            shoulder=(142, 82),
            hip=(144, 120),
            arm_front=((142, 82), (146, 54), (150, 27)),
            leg_front=((144, 120), (184, 120), (222, 120)),
            active_joints=((142, 82), (144, 120)),
        ),
        phase_b=Figure(
            head=(146, 22),
            shoulder=(146, 40),
            hip=(146, 82),
            arm_front=((146, 40), (130, 54), (150, 27)),
            leg_front=((146, 82), (186, 82), (224, 82)),
            active_joints=((130, 54), (146, 82)),
        ),
        motion_arc="M 232 116 L 232 82",
    ),
    PoseSpec(
        pose_id="pullup-archer",
        title="Archer Pull-up Pose",
        description="Unilateral pull toward one hand while the opposite arm stays straight.",
        apparatus="bar",
        phase_a=Figure(
            head=(160, 68),
            shoulder=(160, 82),
            hip=(160, 122),
            arm_front=((148, 82), (128, 54), (110, 27)),
            arm_back=((172, 82), (192, 54), (210, 27)),
            leg_front=((155, 122), (155, 145), (155, 166)),
            leg_back=((165, 122), (165, 145), (165, 166)),
            active_joints=((110, 27), (210, 27)),
        ),
        phase_b=Figure(
            head=(118, 26),
            shoulder=(122, 42),
            hip=(136, 86),
            arm_front=((114, 42), (98, 52), (110, 27)),
            arm_back=((130, 42), (170, 34), (210, 27)),
            leg_front=((132, 86), (136, 116), (140, 144)),
            leg_back=((142, 86), (148, 116), (154, 144)),
            active_joints=((114, 42), (98, 52)),
        ),
        motion_arc="M 156 64 Q 134 52 122 36",
    ),
    PoseSpec(
        pose_id="muscle-up",
        title="Bar Muscle-Up Pose",
        description="Explosive pull transitioning over the bar into straight-arm support.",
        apparatus="low_bar",
        phase_a=Figure(
            head=(156, 108),
            shoulder=(156, 120),
            hip=(146, 148),
            arm_front=((156, 120), (156, 102), (156, 86)),
            leg_front=((146, 148), (126, 152), (108, 154)),
            active_joints=((156, 120), (156, 86)),
        ),
        phase_b=Figure(
            head=(162, 26),
            shoulder=(158, 42),
            hip=(152, 84),
            arm_front=((158, 42), (156, 64), (156, 85)),
            leg_front=((152, 84), (154, 116), (152, 146)),
            active_joints=((158, 42), (156, 85)),
        ),
        motion_arc="M 176 118 Q 196 84 176 40",
    ),
    PoseSpec(
        pose_id="row-horizontal",
        title="Horizontal Row Pose",
        description="Inverted bodyweight row pulling chest up to a low bar with rigid torso.",
        apparatus="low_bar",
        phase_a=Figure(
            head=(112, 124),
            shoulder=(130, 128),
            hip=(186, 138),
            arm_front=((130, 128), (138, 106), (146, 86)),
            leg_front=((186, 138), (218, 145), (250, 152)),
            active_joints=((130, 128), (146, 86)),
        ),
        phase_b=Figure(
            head=(118, 92),
            shoulder=(136, 98),
            hip=(190, 124),
            arm_front=((136, 98), (124, 110), (146, 86)),
            leg_front=((190, 124), (220, 138), (250, 152)),
            active_joints=((136, 98), (124, 110)),
        ),
        motion_arc="M 102 122 L 106 96",
    ),
    PoseSpec(
        pose_id="row-front-lever",
        title="Tuck Front Lever Row Pose",
        description="Horizontal pull in tucked front-lever position with hips parallel to shoulders.",
        apparatus="bar",
        phase_a=Figure(
            head=(114, 92),
            shoulder=(132, 92),
            hip=(182, 92),
            arm_front=((132, 92), (144, 60), (156, 27)),
            leg_front=((182, 92), (166, 66), (192, 74)),
            active_joints=((132, 92), (182, 92)),
        ),
        phase_b=Figure(
            head=(118, 60),
            shoulder=(136, 60),
            hip=(186, 60),
            arm_front=((136, 60), (128, 44), (156, 27)),
            leg_front=((186, 60), (170, 36), (196, 44)),
            active_joints=((136, 60), (128, 44)),
        ),
        axis_line=((106, 92), (212, 92)),
        motion_arc="M 206 90 L 206 62",
    ),
    # ==================== SKILLS (8) ====================
    PoseSpec(
        pose_id="l-sit",
        title="L-Sit Hold Pose",
        description="Straight-arm support holding straight legs horizontal with depressed shoulders.",
        apparatus="parallettes",
        phase_a=Figure(
            head=(146, 56),
            shoulder=(148, 74),
            hip=(152, 116),
            arm_front=((148, 74), (150, 105), (152, 136)),
            leg_front=((152, 116), (194, 116), (236, 116)),
            active_joints=((148, 74), (152, 116)),
        ),
        axis_line=((152, 116), (246, 116)),
    ),
    PoseSpec(
        pose_id="v-sit",
        title="V-Sit Hold Pose",
        description="Advanced compressed support elevating straight legs above horizontal.",
        apparatus="parallettes",
        phase_a=Figure(
            head=(138, 62),
            shoulder=(146, 78),
            hip=(160, 116),
            arm_front=((146, 78), (149, 107), (152, 136)),
            leg_front=((160, 116), (186, 86), (210, 56)),
            active_joints=((146, 78), (160, 116)),
        ),
        axis_line=((160, 116), (220, 46)),
    ),
    PoseSpec(
        pose_id="planche-lean",
        title="Planche Lean Hold Pose",
        description="Protracted straight-arm lean shifting shoulders far ahead of hands.",
        apparatus="floor",
        phase_a=Figure(
            head=(248, 94),
            shoulder=(230, 102),
            hip=(156, 124),
            spine_ctrl=(194, 106),
            arm_front=((230, 102), (206, 127), (182, 152)),
            leg_front=((156, 124), (118, 138), (82, 152)),
            active_joints=((230, 102), (182, 152)),
        ),
        axis_line=((182, 74), (182, 154)),
    ),
    PoseSpec(
        pose_id="frog-stand",
        title="Frog Stand / Crow Balance Pose",
        description="Bent-arm balance resting knees on upper arms with feet lifted off the floor.",
        apparatus="floor",
        phase_a=Figure(
            head=(224, 104),
            shoulder=(202, 108),
            hip=(152, 92),
            arm_front=((202, 108), (190, 128), (182, 152)),
            leg_front=((152, 92), (186, 120), (148, 126)),
            active_joints=((182, 152), (190, 128)),
        ),
        axis_line=((182, 78), (182, 154)),
    ),
    PoseSpec(
        pose_id="tuck-planche",
        title="Tuck Planche Hold Pose",
        description="Straight-arm horizontal balance with knees tucked tightly beneath hips.",
        apparatus="parallettes",
        phase_a=Figure(
            head=(228, 76),
            shoulder=(208, 84),
            hip=(154, 84),
            spine_ctrl=(182, 76),
            arm_front=((208, 84), (190, 110), (174, 136)),
            leg_front=((154, 84), (168, 114), (144, 112)),
            active_joints=((208, 84), (174, 136)),
        ),
        axis_line=((134, 84), (240, 84)),
    ),
    PoseSpec(
        pose_id="straddle-planche",
        title="Straddle Planche Hold Pose",
        description="Full straight-arm horizontal lever with extended legs balanced parallel to floor.",
        apparatus="parallettes",
        phase_a=Figure(
            head=(236, 78),
            shoulder=(216, 84),
            hip=(162, 84),
            arm_front=((216, 84), (196, 110), (176, 136)),
            leg_front=((162, 84), (124, 86), (86, 88)),
            leg_back=((162, 84), (126, 78), (92, 74)),
            active_joints=((216, 84), (162, 84)),
        ),
        axis_line=((76, 84), (248, 84)),
    ),
    PoseSpec(
        pose_id="handstand-wall",
        title="Wall Handstand Hold Pose",
        description="Stacked vertical handstand line aligned against a wall.",
        apparatus="wall",
        phase_a=Figure(
            head=(224, 122),
            shoulder=(224, 106),
            hip=(234, 66),
            arm_front=((224, 106), (222, 129), (220, 152)),
            leg_front=((234, 66), (241, 44), (248, 20)),
            active_joints=((224, 106), (234, 66)),
        ),
        axis_line=((220, 18), (220, 154)),
    ),
    PoseSpec(
        pose_id="handstand-freestanding",
        title="Freestanding Handstand Hold Pose",
        description="Stacked vertical balance over hands with ribs tucked and toes pointed.",
        apparatus="floor",
        phase_a=Figure(
            head=(160, 122),
            shoulder=(160, 106),
            hip=(160, 66),
            arm_front=((160, 106), (160, 129), (160, 152)),
            leg_front=((160, 66), (160, 42), (160, 18)),
            active_joints=((160, 152), (160, 106), (160, 66)),
        ),
        axis_line=((160, 14), (160, 154)),
    ),
    # ==================== CORE (8) ====================
    PoseSpec(
        pose_id="plank-low",
        title="Forearm Plank Hold Pose",
        description="Isometric elbow plank maintaining straight line from head to heels.",
        apparatus="floor",
        phase_a=Figure(
            head=(234, 118),
            shoulder=(216, 122),
            hip=(148, 128),
            arm_front=((216, 122), (212, 150), (234, 150)),
            leg_front=((148, 128), (114, 140), (80, 152)),
            active_joints=((216, 122), (148, 128)),
        ),
        axis_line=((80, 152), (236, 118)),
    ),
    PoseSpec(
        pose_id="hollow-body",
        title="Hollow Body Hold Pose",
        description="Supine banana shape with lower back pressed flat and arms overhead.",
        apparatus="floor",
        phase_a=Figure(
            head=(112, 126),
            shoulder=(126, 138),
            hip=(174, 148),
            spine_ctrl=(150, 152),
            arm_front=((126, 138), (100, 124), (76, 112)),
            leg_front=((174, 148), (212, 136), (248, 122)),
            active_joints=((150, 148), (174, 148)),
        ),
        axis_line=((76, 112), (248, 122)),
    ),
    PoseSpec(
        pose_id="arch-body",
        title="Arch Body / Superman Hold Pose",
        description="Prone posterior-chain hold lifting chest, arms, and straight legs off the floor.",
        apparatus="floor",
        phase_a=Figure(
            head=(216, 122),
            shoulder=(202, 134),
            hip=(154, 146),
            spine_ctrl=(178, 148),
            arm_front=((202, 134), (226, 122), (250, 112)),
            leg_front=((154, 146), (118, 138), (82, 126)),
            active_joints=((178, 146), (202, 134)),
        ),
        axis_line=((82, 126), (250, 112)),
    ),
    PoseSpec(
        pose_id="sit-up",
        title="Sit-Up / Crunch Pose",
        description="Supine trunk flexion curling torso up toward bent knees.",
        apparatus="floor",
        phase_a=Figure(
            head=(98, 144),
            shoulder=(116, 148),
            hip=(166, 148),
            arm_front=((116, 148), (126, 130), (144, 128)),
            leg_front=((166, 148), (200, 116), (224, 152)),
            active_joints=((166, 148),),
        ),
        phase_b=Figure(
            head=(156, 84),
            shoulder=(158, 102),
            hip=(166, 148),
            arm_front=((158, 102), (178, 106), (196, 108)),
            leg_front=((166, 148), (200, 116), (224, 152)),
            active_joints=((158, 102), (166, 148)),
        ),
        motion_arc="M 102 132 Q 116 92 146 82",
    ),
    PoseSpec(
        pose_id="russian-twist",
        title="Russian Twist Pose",
        description="Seated V-balance rotating torso and hands side-to-side.",
        apparatus="floor",
        phase_a=Figure(
            head=(128, 86),
            shoulder=(136, 104),
            hip=(162, 144),
            arm_front=((136, 104), (156, 114), (174, 112)),
            leg_front=((162, 144), (196, 118), (226, 134)),
            active_joints=((136, 104), (174, 112)),
        ),
        phase_b=Figure(
            head=(134, 86),
            shoulder=(142, 104),
            hip=(162, 144),
            arm_front=((142, 104), (126, 122), (114, 128)),
            leg_front=((162, 144), (196, 118), (226, 134)),
            active_joints=((142, 104), (114, 128)),
        ),
        motion_arc="M 172 106 Q 144 134 118 122",
    ),
    PoseSpec(
        pose_id="hanging-leg-raise",
        title="Hanging Leg Raise Pose",
        description="Controlled leg raise from bar hang curling pelvis upward toward the bar.",
        apparatus="bar",
        phase_a=Figure(
            head=(142, 62),
            shoulder=(144, 78),
            hip=(146, 118),
            arm_front=((144, 78), (146, 52), (148, 27)),
            leg_front=((146, 118), (148, 144), (150, 168)),
            active_joints=((146, 118),),
        ),
        phase_b=Figure(
            head=(132, 60),
            shoulder=(138, 76),
            hip=(152, 110),
            arm_front=((138, 76), (143, 52), (148, 27)),
            leg_front=((152, 110), (182, 82), (206, 52)),
            active_joints=((152, 110), (206, 52)),
        ),
        motion_arc="M 164 160 Q 204 128 212 64",
    ),
    PoseSpec(
        pose_id="pike-compression",
        title="Sitting Pike Compression Pose",
        description="Seated active pike lifting straight legs off the floor with hands planted forward.",
        apparatus="floor",
        phase_a=Figure(
            head=(140, 86),
            shoulder=(134, 102),
            hip=(124, 148),
            arm_front=((134, 102), (156, 126), (176, 152)),
            leg_front=((124, 148), (176, 149), (226, 150)),
            active_joints=((124, 148), (176, 152)),
        ),
        phase_b=Figure(
            head=(146, 88),
            shoulder=(138, 104),
            hip=(124, 148),
            arm_front=((138, 104), (158, 128), (176, 152)),
            leg_front=((124, 148), (174, 134), (222, 118)),
            active_joints=((124, 148), (222, 118)),
        ),
        motion_arc="M 232 148 L 228 122",
    ),
    PoseSpec(
        pose_id="dragon-flag",
        title="Dragon Flag Pose",
        description="Rigid body lever pivoting from upper back while hands anchor behind head.",
        apparatus="floor",
        phase_a=Figure(
            head=(110, 144),
            shoulder=(128, 146),
            hip=(146, 102),
            arm_front=((128, 146), (104, 146), (86, 146)),
            leg_front=((146, 102), (160, 68), (174, 34)),
            active_joints=((128, 146), (146, 102)),
        ),
        phase_b=Figure(
            head=(110, 144),
            shoulder=(128, 146),
            hip=(178, 132),
            arm_front=((128, 146), (104, 146), (86, 146)),
            leg_front=((178, 132), (214, 122), (250, 112)),
            active_joints=((128, 146), (178, 132)),
        ),
        motion_arc="M 184 40 Q 232 62 252 104",
    ),
    # ==================== LEGS (6) ====================
    PoseSpec(
        pose_id="squat-bodyweight",
        title="Bodyweight Squat Pose",
        description="Full-depth bilateral squat tracking knees over toes with tall chest.",
        apparatus="floor",
        phase_a=Figure(
            head=(152, 34),
            shoulder=(152, 50),
            hip=(152, 94),
            arm_front=((152, 50), (156, 74), (160, 96)),
            leg_front=((152, 94), (154, 124), (154, 152)),
            active_joints=((152, 94), (154, 124)),
        ),
        phase_b=Figure(
            head=(164, 72),
            shoulder=(156, 88),
            hip=(136, 126),
            arm_front=((156, 88), (186, 86), (212, 84)),
            leg_front=((136, 126), (174, 120), (154, 152)),
            active_joints=((136, 126), (174, 120)),
        ),
        motion_arc="M 134 50 L 126 116",
    ),
    PoseSpec(
        pose_id="squat-archer",
        title="Archer / Cossack Squat Pose",
        description="Wide-stance lateral squat sinking onto one bent leg while the opposite leg extends straight.",
        apparatus="floor",
        phase_a=Figure(
            head=(160, 38),
            shoulder=(160, 54),
            hip=(160, 96),
            arm_front=((152, 54), (138, 76), (132, 96)),
            arm_back=((168, 54), (182, 76), (188, 96)),
            leg_front=((154, 96), (132, 124), (112, 152)),
            leg_back=((166, 96), (188, 124), (208, 152)),
            active_joints=((154, 96), (112, 152)),
        ),
        phase_b=Figure(
            head=(122, 82),
            shoulder=(120, 96),
            hip=(116, 130),
            arm_front=((114, 96), (132, 100), (150, 98)),
            leg_front=((116, 130), (102, 126), (112, 152)),
            leg_back=((122, 130), (168, 140), (216, 152)),
            active_joints=((116, 130), (102, 126)),
        ),
        motion_arc="M 152 44 Q 130 56 120 74",
    ),
    PoseSpec(
        pose_id="squat-pistol",
        title="Pistol Squat Pose",
        description="Single-leg deep squat with free leg extended straight forward off the ground.",
        apparatus="floor",
        phase_a=Figure(
            head=(150, 34),
            shoulder=(150, 50),
            hip=(150, 94),
            arm_front=((150, 50), (176, 54), (202, 56)),
            leg_front=((150, 94), (152, 124), (152, 152)),
            leg_back=((150, 94), (184, 102), (214, 108)),
            active_joints=((150, 94), (152, 124)),
        ),
        phase_b=Figure(
            head=(158, 78),
            shoulder=(150, 94),
            hip=(132, 132),
            arm_front=((150, 94), (182, 92), (212, 90)),
            leg_front=((132, 132), (168, 126), (152, 152)),
            leg_back=((132, 132), (178, 132), (222, 132)),
            active_joints=((132, 132), (168, 126)),
        ),
        motion_arc="M 134 52 L 124 122",
    ),
    PoseSpec(
        pose_id="lunge-split",
        title="Split Squat / Lunge Pose",
        description="Unilateral split stance dropping back knee vertically under the hips.",
        apparatus="floor",
        phase_a=Figure(
            head=(160, 36),
            shoulder=(160, 52),
            hip=(160, 94),
            arm_front=((160, 52), (156, 74), (158, 94)),
            leg_front=((160, 94), (180, 122), (194, 152)),
            leg_back=((160, 94), (138, 122), (120, 152)),
            active_joints=((160, 94), (180, 122)),
        ),
        phase_b=Figure(
            head=(164, 62),
            shoulder=(162, 78),
            hip=(158, 118),
            arm_front=((162, 78), (158, 98), (160, 116)),
            leg_front=((158, 118), (194, 118), (194, 152)),
            leg_back=((158, 118), (152, 148), (120, 152)),
            active_joints=((194, 118), (152, 148)),
        ),
        motion_arc="M 142 54 L 142 108",
    ),
    PoseSpec(
        pose_id="calf-raise",
        title="Single-Leg Calf Raise Pose",
        description="Full plantarflexion raising heel high off an elevated edge.",
        apparatus="box",
        phase_a=Figure(
            head=(224, 24),
            shoulder=(224, 40),
            hip=(224, 80),
            arm_front=((224, 40), (222, 62), (224, 80)),
            leg_front=((224, 80), (224, 108), (226, 130)),
            leg_back=((224, 80), (210, 102), (198, 112)),
            active_joints=((226, 130),),
        ),
        phase_b=Figure(
            head=(224, 14),
            shoulder=(224, 30),
            hip=(224, 70),
            arm_front=((224, 30), (222, 52), (224, 70)),
            leg_front=((224, 70), (224, 98), (228, 122)),
            leg_back=((224, 70), (210, 92), (198, 102)),
            active_joints=((228, 122),),
        ),
        motion_arc="M 244 132 L 244 114",
    ),
    PoseSpec(
        pose_id="leg-extension-seated",
        title="Seated Leg Extension Pose",
        description="Seated quad extension straightening knees from flexed to locked out.",
        apparatus="floor",
        phase_a=Figure(
            head=(124, 78),
            shoulder=(122, 96),
            hip=(136, 146),
            arm_front=((122, 96), (112, 124), (104, 152)),
            leg_front=((136, 146), (174, 122), (196, 152)),
            active_joints=((174, 122),),
        ),
        phase_b=Figure(
            head=(124, 78),
            shoulder=(122, 96),
            hip=(136, 146),
            arm_front=((122, 96), (112, 124), (104, 152)),
            leg_front=((136, 146), (180, 132), (228, 124)),
            active_joints=((180, 132), (228, 124)),
        ),
        motion_arc="M 200 148 Q 220 142 230 128",
    ),
    # ==================== CARDIO (6) ====================
    PoseSpec(
        pose_id="running-in-place",
        title="High Knees / Running in Place Pose",
        description="Alternating quick knee drive with opposite arm swing.",
        apparatus="floor",
        phase_a=Figure(
            head=(162, 34),
            shoulder=(158, 50),
            hip=(156, 94),
            arm_front=((158, 50), (172, 70), (188, 62)),
            arm_back=((158, 50), (140, 68), (132, 82)),
            leg_front=((156, 94), (192, 94), (188, 128)),
            leg_back=((156, 94), (150, 124), (146, 152)),
            active_joints=((192, 94),),
        ),
        phase_b=Figure(
            head=(162, 34),
            shoulder=(158, 50),
            hip=(156, 94),
            arm_front=((158, 50), (140, 68), (132, 82)),
            arm_back=((158, 50), (172, 70), (188, 62)),
            leg_front=((156, 94), (150, 124), (146, 152)),
            leg_back=((156, 94), (192, 94), (188, 128)),
            active_joints=((156, 94), (146, 152)),
        ),
        motion_arc="M 196 126 Q 204 108 196 92",
    ),
    PoseSpec(
        pose_id="mountain-climber",
        title="Mountain Climber Pose",
        description="High-plank alternating knee drives toward chest.",
        apparatus="floor",
        phase_a=Figure(
            head=(228, 86),
            shoulder=(212, 96),
            hip=(146, 118),
            arm_front=((212, 96), (214, 124), (216, 152)),
            leg_front=((146, 118), (182, 126), (170, 148)),
            leg_back=((146, 118), (112, 136), (80, 152)),
            active_joints=((182, 126), (212, 96)),
        ),
        phase_b=Figure(
            head=(228, 86),
            shoulder=(212, 96),
            hip=(146, 118),
            arm_front=((212, 96), (214, 124), (216, 152)),
            leg_front=((146, 118), (112, 136), (80, 152)),
            leg_back=((146, 118), (182, 126), (170, 148)),
            active_joints=((146, 118), (216, 152)),
        ),
        motion_arc="M 122 142 L 178 134",
    ),
    PoseSpec(
        pose_id="jumping-jack",
        title="Jumping Jack / Star Jump Pose",
        description="Rhythmic jump alternating feet together/arms down with wide stance/arms overhead.",
        apparatus="floor",
        phase_a=Figure(
            head=(160, 42),
            shoulder=(160, 58),
            hip=(160, 98),
            arm_front=((152, 58), (148, 80), (146, 100)),
            arm_back=((168, 58), (172, 80), (174, 100)),
            leg_front=((156, 98), (156, 126), (155, 152)),
            leg_back=((164, 98), (164, 126), (165, 152)),
            active_joints=((152, 58), (168, 58)),
        ),
        phase_b=Figure(
            head=(160, 34),
            shoulder=(160, 50),
            hip=(160, 92),
            arm_front=((152, 50), (130, 32), (120, 16)),
            arm_back=((168, 50), (190, 32), (200, 16)),
            leg_front=((154, 92), (138, 122), (122, 152)),
            leg_back=((166, 92), (182, 122), (198, 152)),
            active_joints=((120, 16), (200, 16)),
        ),
        motion_arc="M 126 92 Q 112 56 120 24",
    ),
    PoseSpec(
        pose_id="jump-rope",
        title="Jump Rope Skip Pose",
        description="Light rhythmic rebound hops on the balls of the feet turning wrists.",
        apparatus="rope",
        phase_a=Figure(
            head=(160, 36),
            shoulder=(160, 52),
            hip=(160, 94),
            arm_front=((152, 52), (136, 78), (118, 96)),
            arm_back=((168, 52), (184, 78), (202, 96)),
            leg_front=((156, 94), (155, 124), (154, 150)),
            leg_back=((164, 94), (165, 124), (166, 150)),
            active_joints=((118, 96), (202, 96)),
        ),
        phase_b=Figure(
            head=(160, 24),
            shoulder=(160, 40),
            hip=(160, 82),
            arm_front=((152, 40), (136, 68), (118, 86)),
            arm_back=((168, 40), (184, 68), (202, 86)),
            leg_front=((156, 82), (154, 112), (154, 136)),
            leg_back=((164, 82), (166, 112), (166, 136)),
            active_joints=((154, 136), (166, 136)),
        ),
        motion_arc="M 160 150 L 160 132",
    ),
    PoseSpec(
        pose_id="plyo-jump",
        title="Plyometric / Tuck Jump Pose",
        description="Explosive vertical jump tucking knees cleanly in mid-air.",
        apparatus="floor",
        phase_a=Figure(
            head=(162, 62),
            shoulder=(156, 78),
            hip=(142, 116),
            arm_front=((156, 78), (136, 96), (124, 110)),
            leg_front=((142, 116), (168, 128), (154, 152)),
            active_joints=((142, 116), (168, 128)),
        ),
        phase_b=Figure(
            head=(160, 26),
            shoulder=(160, 42),
            hip=(156, 82),
            arm_front=((160, 42), (178, 56), (188, 70)),
            leg_front=((156, 82), (186, 74), (166, 102)),
            active_joints=((186, 74), (156, 82)),
        ),
        motion_arc="M 124 128 L 124 54",
    ),
    PoseSpec(
        pose_id="burpee",
        title="Burpee Pose",
        description="Full-body conditioning transition from floor plank to vertical jump.",
        apparatus="floor",
        phase_a=Figure(
            head=(224, 96),
            shoulder=(208, 106),
            hip=(146, 128),
            arm_front=((208, 106), (210, 130), (212, 152)),
            leg_front=((146, 128), (114, 140), (84, 152)),
            active_joints=((208, 106), (146, 128)),
        ),
        phase_b=Figure(
            head=(160, 34),
            shoulder=(160, 50),
            hip=(160, 90),
            arm_front=((154, 50), (148, 30), (146, 14)),
            arm_back=((166, 50), (172, 30), (174, 14)),
            leg_front=((156, 90), (156, 116), (155, 138)),
            leg_back=((164, 90), (164, 116), (165, 138)),
            active_joints=((146, 14), (174, 14)),
        ),
        motion_arc="M 196 106 Q 190 62 178 36",
    ),
    # ==================== MOBILITY (8) ====================
    PoseSpec(
        pose_id="shoulder-mobility",
        title="Shoulder Mobility & Circles Pose",
        description="Controlled full-range overhead shoulder flexion, circles, and scapular glides.",
        apparatus="floor",
        phase_a=Figure(
            head=(160, 38),
            shoulder=(160, 54),
            hip=(160, 98),
            arm_front=((150, 54), (124, 58), (102, 62)),
            arm_back=((170, 54), (196, 58), (218, 62)),
            leg_front=((155, 98), (154, 126), (152, 152)),
            leg_back=((165, 98), (166, 126), (168, 152)),
            active_joints=((150, 54), (170, 54)),
        ),
        phase_b=Figure(
            head=(160, 38),
            shoulder=(160, 54),
            hip=(160, 98),
            arm_front=((150, 54), (138, 32), (144, 16)),
            arm_back=((170, 54), (182, 32), (176, 16)),
            leg_front=((155, 98), (154, 126), (152, 152)),
            leg_back=((165, 98), (166, 126), (168, 152)),
            active_joints=((144, 16), (176, 16)),
        ),
        motion_arc="M 106 54 A 46 46 0 0 1 140 18",
    ),
    PoseSpec(
        pose_id="prayer-stretch",
        title="Prayer Stretch Pose",
        description="Kneeling thoracic and latissimus stretch opening shoulders toward the floor.",
        apparatus="box",
        phase_a=Figure(
            head=(176, 114),
            shoulder=(184, 112),
            hip=(126, 118),
            spine_ctrl=(156, 124),
            arm_front=((184, 112), (208, 118), (232, 122)),
            leg_front=((126, 118), (134, 150), (96, 152)),
            active_joints=((184, 112), (156, 122)),
        ),
        axis_line=((126, 118), (232, 122)),
    ),
    PoseSpec(
        pose_id="trunk-mobility",
        title="Trunk Rotation & Side Bend Pose",
        description="Dynamic lateral flexion and thoracic rotation mobilizing spine and hips.",
        apparatus="floor",
        phase_a=Figure(
            head=(142, 42),
            shoulder=(148, 56),
            hip=(160, 98),
            spine_ctrl=(150, 76),
            arm_front=((144, 56), (124, 34), (112, 20)),
            arm_back=((154, 56), (136, 76), (126, 94)),
            leg_front=((154, 98), (146, 126), (140, 152)),
            leg_back=((166, 98), (174, 126), (180, 152)),
            active_joints=((148, 56), (160, 98)),
        ),
        phase_b=Figure(
            head=(178, 42),
            shoulder=(172, 56),
            hip=(160, 98),
            spine_ctrl=(170, 76),
            arm_front=((176, 56), (196, 34), (208, 20)),
            arm_back=((166, 56), (184, 76), (194, 94)),
            leg_front=((154, 98), (146, 126), (140, 152)),
            leg_back=((166, 98), (174, 126), (180, 152)),
            active_joints=((172, 56), (160, 98)),
        ),
        motion_arc="M 122 20 Q 160 10 198 20",
    ),
    PoseSpec(
        pose_id="pike-stretch",
        title="Seated Pike Stretch Pose",
        description="Forward fold hinging at the hips with long spine reaching toward toes.",
        apparatus="floor",
        phase_a=Figure(
            head=(174, 114),
            shoulder=(164, 124),
            hip=(116, 148),
            arm_front=((164, 124), (194, 136), (222, 146)),
            leg_front=((116, 148), (172, 149), (226, 150)),
            active_joints=((116, 148), (222, 146)),
        ),
        axis_line=((116, 148), (236, 148)),
    ),
    PoseSpec(
        pose_id="straddle-stretch",
        title="Seated Straddle Stretch Pose",
        description="Wide-legged seated pancake stretch leaning forward with open hips.",
        apparatus="floor",
        phase_a=Figure(
            head=(160, 68),
            shoulder=(160, 84),
            hip=(160, 124),
            arm_front=((152, 84), (138, 112), (132, 140)),
            arm_back=((168, 84), (182, 112), (188, 140)),
            leg_front=((154, 124), (112, 136), (72, 148)),
            leg_back=((166, 124), (208, 136), (248, 148)),
            active_joints=((160, 124), (132, 140), (188, 140)),
        ),
        axis_line=((72, 148), (248, 148)),
    ),
    PoseSpec(
        pose_id="ankle-knee-mobility",
        title="Knee-to-Wall Ankle Mobility Pose",
        description="Half-kneeling ankle dorsiflexion driving front knee forward toward a wall.",
        apparatus="wall",
        phase_a=Figure(
            head=(174, 62),
            shoulder=(174, 78),
            hip=(170, 118),
            arm_front=((174, 78), (204, 78), (232, 78)),
            leg_front=((170, 118), (210, 118), (212, 152)),
            leg_back=((170, 118), (168, 150), (134, 152)),
            active_joints=((210, 118), (212, 152)),
        ),
        phase_b=Figure(
            head=(192, 64),
            shoulder=(192, 80),
            hip=(186, 118),
            arm_front=((192, 80), (222, 78), (250, 76)),
            leg_front=((186, 118), (246, 118), (212, 152)),
            leg_back=((186, 118), (168, 150), (134, 152)),
            active_joints=((246, 118), (212, 152)),
        ),
        motion_arc="M 212 108 L 244 108",
    ),
    PoseSpec(
        pose_id="leg-swing",
        title="Dynamic Leg Swing Pose",
        description="Standing controlled active leg swing mobilizing hip flexors and hamstrings.",
        apparatus="floor",
        phase_a=Figure(
            head=(156, 34),
            shoulder=(156, 50),
            hip=(156, 94),
            arm_front=((156, 50), (184, 56), (210, 62)),
            leg_front=((156, 94), (156, 124), (156, 152)),
            leg_back=((156, 94), (144, 124), (132, 150)),
            active_joints=((156, 94),),
        ),
        phase_b=Figure(
            head=(156, 34),
            shoulder=(156, 50),
            hip=(156, 94),
            arm_front=((156, 50), (186, 62), (214, 72)),
            leg_front=((156, 94), (156, 124), (156, 152)),
            leg_back=((156, 94), (190, 82), (222, 70)),
            active_joints=((156, 94), (222, 70)),
        ),
        motion_arc="M 142 146 Q 204 132 222 80",
    ),
    PoseSpec(
        pose_id="backbend-bridge",
        title="Bridge / Backbend Pose",
        description="Thoracic and hip extension opening front body in a supported bridge arch.",
        apparatus="floor",
        phase_a=Figure(
            head=(112, 120),
            shoulder=(124, 102),
            hip=(184, 96),
            spine_ctrl=(154, 76),
            arm_front=((124, 102), (112, 126), (104, 152)),
            leg_front=((184, 96), (212, 118), (216, 152)),
            active_joints=((154, 86), (124, 102), (184, 96)),
        ),
        axis_line=((104, 152), (216, 152)),
    ),
]


# ---------------------------------------------------------------------------
# 8 Static Public-Domain (CC0-1.0) Movement-Family Fallback SVGs
# ---------------------------------------------------------------------------

STATIC_FALLBACKS: list[tuple[str, str, str, str, Figure]] = [
    (
        "push",
        "Push Movement — Static Fallback",
        "Public-domain static fallback silhouette for push movements.",
        "floor",
        Figure(
            head=(230, 88),
            shoulder=(214, 100),
            hip=(146, 124),
            arm_front=((214, 100), (216, 126), (218, 152)),
            leg_front=((146, 124), (112, 138), (78, 152)),
            active_joints=((214, 100), (218, 152)),
        ),
    ),
    (
        "pull",
        "Pull Movement — Static Fallback",
        "Public-domain static fallback silhouette for pull movements.",
        "bar",
        Figure(
            head=(160, 26),
            shoulder=(160, 44),
            hip=(160, 88),
            arm_front=((148, 44), (132, 54), (138, 27)),
            arm_back=((172, 44), (188, 54), (182, 27)),
            leg_front=((155, 88), (154, 118), (153, 146)),
            leg_back=((165, 88), (166, 118), (167, 146)),
            active_joints=((148, 44), (172, 44)),
        ),
    ),
    (
        "legs",
        "Lower Body Movement — Static Fallback",
        "Public-domain static fallback silhouette for leg movements.",
        "floor",
        Figure(
            head=(164, 72),
            shoulder=(156, 88),
            hip=(136, 126),
            arm_front=((156, 88), (186, 86), (212, 84)),
            leg_front=((136, 126), (174, 120), (154, 152)),
            active_joints=((136, 126), (174, 120)),
        ),
    ),
    (
        "core",
        "Core Movement — Static Fallback",
        "Public-domain static fallback silhouette for core movements.",
        "floor",
        Figure(
            head=(112, 126),
            shoulder=(126, 138),
            hip=(174, 148),
            spine_ctrl=(150, 152),
            arm_front=((126, 138), (100, 124), (76, 112)),
            leg_front=((174, 148), (212, 136), (248, 122)),
            active_joints=((150, 148), (174, 148)),
        ),
    ),
    (
        "skills",
        "Calisthenics Skill — Static Fallback",
        "Public-domain static fallback silhouette for calisthenics skill holds.",
        "parallettes",
        Figure(
            head=(146, 56),
            shoulder=(148, 74),
            hip=(152, 116),
            arm_front=((148, 74), (150, 105), (152, 136)),
            leg_front=((152, 116), (194, 116), (236, 116)),
            active_joints=((148, 74), (152, 116)),
        ),
    ),
    (
        "cardio",
        "Cardio Movement — Static Fallback",
        "Public-domain static fallback silhouette for cardio conditioning movements.",
        "floor",
        Figure(
            head=(162, 34),
            shoulder=(158, 50),
            hip=(156, 94),
            arm_front=((158, 50), (174, 70), (190, 62)),
            arm_back=((158, 50), (140, 68), (130, 82)),
            leg_front=((156, 94), (192, 94), (188, 128)),
            leg_back=((156, 94), (150, 124), (146, 152)),
            active_joints=((192, 94), (156, 94)),
        ),
    ),
    (
        "mobility",
        "Mobility Movement — Static Fallback",
        "Public-domain static fallback silhouette for mobility and stretching movements.",
        "floor",
        Figure(
            head=(160, 38),
            shoulder=(160, 54),
            hip=(160, 98),
            arm_front=((150, 54), (134, 32), (140, 16)),
            arm_back=((170, 54), (186, 32), (180, 16)),
            leg_front=((155, 98), (154, 126), (152, 152)),
            leg_back=((165, 98), (166, 126), (168, 152)),
            active_joints=((150, 54), (170, 54)),
        ),
    ),
    (
        "general",
        "Calisthenics Movement — Static Fallback",
        "Public-domain static fallback silhouette for general bodyweight movements.",
        "floor",
        Figure(
            head=(160, 36),
            shoulder=(160, 52),
            hip=(160, 96),
            arm_front=((152, 52), (138, 76), (134, 98)),
            arm_back=((168, 52), (182, 76), (186, 98)),
            leg_front=((155, 96), (154, 124), (152, 152)),
            leg_back=((165, 96), (166, 124), (168, 152)),
            active_joints=((160, 52), (160, 96)),
        ),
    ),
]


# ---------------------------------------------------------------------------
# Explicit Slug -> Pose ID Mapping for All 137 Curated Catalog Exercises
# ---------------------------------------------------------------------------

SLUG_TO_POSE: dict[str, str] = {
    # Push (31)
    "wall-pushup": "pushup-wall",
    "wall-triceps-pushup": "pushup-wall",
    "wall-fingertip-pushup": "pushup-wall",
    "incline-pushup": "pushup-incline",
    "incline-fingertip-pushup": "pushup-incline",
    "half-pushup": "pushup-floor",
    "pushup-eccentric": "pushup-floor",
    "pushup": "pushup-floor",
    "wide-pushup": "pushup-floor",
    "diamond-pushup": "pushup-floor",
    "clap-pushup": "pushup-floor",
    "decline-pushup": "pushup-decline",
    "decline-wide-pushup": "pushup-decline",
    "decline-diamond-pushup": "pushup-decline",
    "archer-pushup": "pushup-archer",
    "half-one-arm-pushup": "pushup-archer",
    "one-arm-pushup": "pushup-archer",
    "pseudo-planche-pushup": "pushup-pseudo-planche",
    "hindu-pushup": "pushup-hindu",
    "long-sphinx-pushup": "pushup-hindu",
    "pike-pushup": "pushup-pike",
    "deep-pike-pushup": "pushup-pike",
    "decline-pike-pushup": "pushup-pike",
    "decline-deep-pike-pushup": "pushup-pike",
    "wall-headstand-pushup": "handstand-pushup",
    "wall-handstand-pushup": "handstand-pushup",
    "straight-legs-bench-dip": "dip-bench",
    "dip": "dip-parallel",
    "l-sit-dip": "dip-parallel",
    "single-bar-dip": "dip-bar",
    "ring-dip": "dip-rings",
    # Pull (18)
    "dead-hang": "hang-bar",
    "active-hang": "hang-bar",
    "scapular-pull": "hang-bar",
    "one-arm-hang": "hang-bar",
    "l-sit-active-hang": "hang-l-sit",
    "jackknife-pullup": "pullup-bar",
    "pullup-eccentric": "pullup-bar",
    "chinup": "pullup-bar",
    "pullup": "pullup-bar",
    "wide-pullup": "pullup-bar",
    "behind-the-neck-pullup": "pullup-bar",
    "l-sit-pullup": "pullup-l-sit",
    "archer-pullup": "pullup-archer",
    "muscle-up": "muscle-up",
    "incline-row": "row-horizontal",
    "horizontal-row": "row-horizontal",
    "supinated-grip-horizontal-row": "row-horizontal",
    "tuck-front-lever-row": "row-front-lever",
    # Skills (15)
    "tuck-l-sit-lift": "l-sit",
    "parallettes-tuck-l-sit": "l-sit",
    "parallettes-l-sit": "l-sit",
    "floor-l-sit": "l-sit",
    "v-sit": "v-sit",
    "planche-lean": "planche-lean",
    "frog-stand": "frog-stand",
    "frog-elbow-lever": "frog-stand",
    "tuck-planche": "tuck-planche",
    "advanced-tuck-planche": "tuck-planche",
    "straddle-planche": "straddle-planche",
    "incline-wall-handstand": "handstand-wall",
    "wall-t-handstand": "handstand-wall",
    "chest-to-wall-handstand": "handstand-wall",
    "freestanding-handstand": "handstand-freestanding",
    # Core (19)
    "low-plank": "plank-low",
    "wall-plank": "plank-low",
    "hollow-body-hold": "hollow-body",
    "one-leg-supine-arch-body-hold": "arch-body",
    "arch-body-hold": "arch-body",
    "sit-up": "sit-up",
    "twisting-sit-up": "sit-up",
    "cross-body-crunch": "sit-up",
    "double-crunch": "sit-up",
    "russian-twist": "russian-twist",
    "advanced-hanging-knee-raise": "hanging-leg-raise",
    "hanging-leg-raises": "hanging-leg-raise",
    "hanging-tuck-windshield-wiper": "hanging-leg-raise",
    "one-leg-sitting-pike-compression": "pike-compression",
    "sitting-pike-compression": "pike-compression",
    "lying-advanced-tuck-raise": "dragon-flag",
    "advanced-tuck-dragon-flag": "dragon-flag",
    "one-leg-dragon-flag": "dragon-flag",
    "dragon-flag": "dragon-flag",
    # Legs (12)
    "half-squat": "squat-bodyweight",
    "squat": "squat-bodyweight",
    "deep-squat": "squat-bodyweight",
    "half-archer-squat": "squat-archer",
    "archer-squat": "squat-archer",
    "pigeon-squat": "squat-pistol",
    "pistol-squat": "squat-pistol",
    "wall-lunge": "lunge-split",
    "assisted-incline-lunge": "lunge-split",
    "bulgarian-split-squat": "lunge-split",
    "single-leg-calf-raise": "calf-raise",
    "assisted-sitting-leg-extensions": "leg-extension-seated",
    # Cardio (12)
    "high-knees": "running-in-place",
    "butt-kicks": "running-in-place",
    "mountain-climber": "mountain-climber",
    "jumping-jack": "jumping-jack",
    "lateral-jumping-jack": "jumping-jack",
    "frontal-jumping-jack": "jumping-jack",
    "star-jump": "jumping-jack",
    "jump-rope-basic-skip": "jump-rope",
    "tuck-jump": "plyo-jump",
    "side-to-side-jump": "plyo-jump",
    "jumping-trunk-twists": "plyo-jump",
    "burpee": "burpee",
    # Mobility (30)
    "wall-slide": "shoulder-mobility",
    "standing-triceps-stretch": "shoulder-mobility",
    "hold-hands-behind-the-back": "shoulder-mobility",
    "arms-circles": "shoulder-mobility",
    "twisting-arm-circles": "shoulder-mobility",
    "opposite-arm-circles": "shoulder-mobility",
    "arm-crossover": "shoulder-mobility",
    "elbow-circles": "shoulder-mobility",
    "standing-shoulder-elevation-depression": "shoulder-mobility",
    "standing-shoulder-circles": "shoulder-mobility",
    "standing-shoulder-retraction-protraction": "shoulder-mobility",
    "prayer-stretch": "prayer-stretch",
    "standing-side-bend-arms-up": "trunk-mobility",
    "knee-to-elbow-trunk-twists": "trunk-mobility",
    "trunk-rotation": "trunk-mobility",
    "windmill": "trunk-mobility",
    "hips-circles": "trunk-mobility",
    "touch-sky-and-earth": "trunk-mobility",
    "ostrich-walk": "pike-stretch",
    "wall-pike-stretch": "pike-stretch",
    "sitting-pike-toe-pull": "pike-stretch",
    "sitting-straddle-stretch": "straddle-stretch",
    "knee-to-wall": "ankle-knee-mobility",
    "crazy-toy-soldier-front": "leg-swing",
    "crazy-toy-soldier-side": "leg-swing",
    "crazy-toy-soldier-back": "leg-swing",
    "hip-support-camel-pose": "backbend-bridge",
    "camel-pose": "backbend-bridge",
    "bow-pose": "backbend-bridge",
    "supported-bridge": "backbend-bridge",
}


def generate_svgs() -> tuple[int, int]:
    """Write all pose and fallback SVG files under frontend/public/media/."""
    POSES_DIR.mkdir(parents=True, exist_ok=True)
    FALLBACKS_DIR.mkdir(parents=True, exist_ok=True)

    pose_ids = {spec.pose_id for spec in POSES}
    if len(pose_ids) != len(POSES):
        raise ValueError("Duplicate pose_id detected in POSES")

    for spec in POSES:
        out = POSES_DIR / f"{spec.pose_id}.svg"
        out.write_text(render_pose_svg(spec), encoding="utf-8")

    for family_key, title, desc, apparatus, fig in STATIC_FALLBACKS:
        out = FALLBACKS_DIR / f"{family_key}.svg"
        out.write_text(
            render_static_fallback_svg(family_key, title, desc, apparatus, fig),
            encoding="utf-8",
        )

    return len(POSES), len(STATIC_FALLBACKS)


def update_seed_catalog() -> int:
    """Attach publishable offline SVG pose + CC0-1.0 static fallback media to seed_catalog.json."""
    valid_poses = {spec.pose_id for spec in POSES}
    valid_fallbacks = {item[0] for item in STATIC_FALLBACKS}

    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    exercises = catalog["exercises"]
    updated = 0

    for ex in exercises:
        slug = ex["slug"]
        family = ex["movement_family"]
        pose_id = SLUG_TO_POSE.get(slug)
        if pose_id is None:
            raise KeyError(f"No pose mapping defined for catalog exercise slug '{slug}'")
        if pose_id not in valid_poses:
            raise ValueError(f"Pose '{pose_id}' mapped for '{slug}' does not exist")
        fallback_key = family if family in valid_fallbacks else "general"

        ex["media"] = [
            {
                "media_type": "svg_animation",
                "url_or_path": f"/media/poses/{pose_id}.svg",
                "license": "CC0-1.0",
                "attribution": "Kinesis Minimalist Pose Illustration",
                "publishable": True,
                "sort_order": 0,
            },
            {
                "media_type": "static_image",
                "url_or_path": f"/media/fallbacks/{fallback_key}.svg",
                "license": "CC0-1.0",
                "attribution": "Kinesis Public Domain Static Fallback",
                "publishable": True,
                "sort_order": 1,
            },
        ]
        updated += 1

    CATALOG_PATH.write_text(
        json.dumps(catalog, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return updated


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--update-catalog",
        action="store_true",
        help="Also update backend/data/seed_catalog.json with media entries.",
    )
    args = parser.parse_args()

    poses_count, fallbacks_count = generate_svgs()
    print(f"Generated {poses_count} pose SVGs and {fallbacks_count} static fallback SVGs.")
    if args.update_catalog:
        updated = update_seed_catalog()
        print(f"Updated media entries for {updated} exercises in {CATALOG_PATH.relative_to(REPO_ROOT)}.")


if __name__ == "__main__":
    main()
