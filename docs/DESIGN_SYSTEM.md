# Kinesis — UX & Design System (`T-002`)

> **Status:** Updated draft on branch `docs/T-002-design-system` for review before merge to `main`.  
> **Companion docs:** [PLAN.md](../PLAN.md) · [BACKLOG.md](../BACKLOG.md) · [AGENTS.md](../AGENTS.md)

---

## 1. Stitch Source Reference

This design system and the 5 core mobile PWA wireframes (`390×844`) were generated in **Google Stitch** and are the visual baseline for all frontend implementation (`T-004`, `T-013`–`T-020`).

- **Stitch Project ID:** `5650748770078245817`
- **Stitch Canvas URL:** <https://stitch.google.com/projects/5650748770078245817>

| Canvas Artifact | Node ID | Backing File in Stitch | Frame Size |
| :--- | :--- | :--- | :--- |
| Kinesis — Design System | `node_8736349454117214022` | `DESIGN.md` | Design System |
| Home (Main Summary) | `node_15642739729955115985` | `screens/home/Home.html` | `390×844` |
| Active Workout Player | `node_11786450132739811627` | `screens/active-workout-player/ActiveWorkoutPlayer.html` | `390×844` |
| Routine Builder | `node_3272560416383985068` | `screens/routine-builder/RoutineBuilder.html` | `390×844` |
| Exercise Library | `node_8728891426667335089` | `screens/exercise-library/ExerciseLibrary.html` | `390×844` |
| Workout History & Progress | `node_7596643742249257625` | `screens/workout-history/WorkoutHistory.html` | `390×844` |

Sticker-sheet component references in Stitch: `components/button.html`, `components/card.html`, `components/chip.html`, `components/tabs.html`, `components/typography.html`, and `tailwind.config.js`.

---

## 2. Design Tokens (1:1 from Stitch `DESIGN.md`)

**Aesthetic:** *High-Contrast Athletic Utility* + *Calm Functional Minimalism*. Crisp neutral graphite and slate-charcoal surfaces prevent glare and pure-black halation outdoors, **Electric Cyan** drives primary actions and completion confirmation, **Sky Steel** supports secondary metrics and timers, and **Signal Amber** highlights personal records (`PR`).

**Density:** Compact vertical rhythm (~20% tighter card/row padding and heights than the initial draft) so more exercises and sets fit above the fold on `390×844` while preserving `44px–48px` touch targets on primary controls.

### 2.1 Color Palette

#### Shared Accent / Semantic Tokens
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `pr-gold` | `#FBBF24` | Personal record (`PR`) badges & progression milestones only |
| `on-pr-gold` | `#1C1400` | Text/icon on `pr-gold` |

#### Dark Mode (Default)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `primary` | `#22D3EE` | Electric Cyan — primary CTAs, active states, completed set toggles |
| `on-primary` | `#00363E` | High-contrast label/icon on `primary` |
| `primary-container` | `#0E4F5C` | Subtle active highlights |
| `on-primary-container` | `#A2EEFF` | Text on `primary-container` |
| `secondary` | `#7BD0FF` | Sky Steel — secondary metrics, rest-timer states |
| `on-secondary` | `#00354A` | Text on `secondary` |
| `secondary-container` | `#00354A` | Active chip / badge fills |
| `on-secondary-container` | `#C4E7FF` | Text on `secondary-container` |
| `tertiary` | `#FFD6A3` | Warm amber-tinted accents / intensity cues |
| `on-tertiary` | `#462B00` | Text on `tertiary` |
| `tertiary-container` | `#643F00` | Subtle amber badge background |
| `on-tertiary-container` | `#FFDDB5` | Text on `tertiary-container` |
| `error` | `#FFB4AB` | Destructive / reset / validation error text & icons |
| `on-error` | `#690005` | Text on `error` |
| `error-container` | `#93000A` | Destructive container fill |
| `on-error-container` | `#FFDAD6` | Text on `error-container` |
| `background` | `#111317` | Root app canvas |
| `on-background` | `#F1F5F9` | Primary text on root canvas |
| `surface` | `#111317` | Base canvas surface |
| `surface-dim` | `#0B0D10` | Recessed inputs / deepest backdrop |
| `surface-bright` | `#303640` | Highlighted pressed/hover state |
| `surface-container-lowest` | `#0B0D10` | Numeric wells, recessed timer slots |
| `surface-container-low` | `#181B20` | Persistent bottom navigation & sticky action bars |
| `surface-container` | `#1F2329` | Primary cards & exercise rows |
| `surface-container-high` | `#272C34` | Active focus cards (current exercise, rest timer) |
| `surface-container-highest` | `#303640` | Elevated chips, steppers, modals |
| `on-surface` | `#F1F5F9` | Primary readable text |
| `on-surface-variant` | `#A8B3C4` | Secondary text, metadata, units |
| `outline` | `#7A8699` | Emphasized input / active borders |
| `outline-variant` | `#333A45` | Hairline `1px` card & divider borders |
| `inverse-surface` | `#F1F5F9` | Toast / snackbar surface |
| `inverse-on-surface` | `#111317` | Text on inverse surface |

#### Light Mode (Optional Future Support)
| Token | Hex |
| :--- | :--- |
| `primary` / `on-primary` | `#006877` / `#FFFFFF` |
| `primary-container` / `on-primary-container` | `#22D3EE` / `#00363E` |
| `secondary` / `on-secondary` | `#00668A` / `#FFFFFF` |
| `secondary-container` / `on-secondary-container` | `#C4E7FF` / `#00354A` |
| `tertiary` / `on-tertiary` | `#835400` / `#FFFFFF` |
| `tertiary-container` / `on-tertiary-container` | `#FFDDB5` / `#462B00` |
| `error` / `on-error` | `#BA1A1A` / `#FFFFFF` |
| `error-container` / `on-error-container` | `#FFDAD6` / `#410002` |
| `background` / `on-background` | `#F8FAFC` / `#0F172A` |
| `surface-dim` / `surface-bright` | `#E2E8F0` / `#FFFFFF` |
| `surface-container-lowest` → `highest` | `#FFFFFF` / `#F1F5F9` / `#E2E8F0` / `#CBD5E1` / `#94A3B8` |
| `on-surface-variant` | `#334155` |
| `outline` / `outline-variant` | `#64748B` / `#CBD5E1` |
| `inverse-surface` / `inverse-on-surface` | `#1E2228` / `#F1F5F9` |

### 2.2 Typography

- **Display / Headings:** `Schibsted Grotesk` — bold, unmistakable athletic headings.
- **Title / Body / Labels:** `Commissioner` — clean open counters for fast outdoor scanning.
- **Numbers / Timers / Metrics:** `Spline Sans Mono` with `font-variant-numeric: tabular-nums` so countdowns, rep counters, weights, and progression deltas never jitter.
- **Minimum floor:** `12px` for all labels and badges (outdoor legibility rule).

| Style Token | Font Family | Size | Line Height | Weight | Letter Spacing |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `display-lg` | Schibsted Grotesk | `44px` | `48px` | `700` | `-0.5px` |
| `display-lg-mobile` | Schibsted Grotesk | `30px` | `34px` | `700` | `-0.25px` |
| `headline-lg` | Schibsted Grotesk | `24px` | `28px` | `700` | `-0.25px` |
| `headline-md` | Schibsted Grotesk | `19px` | `24px` | `700` | `0px` |
| `title-lg` | Schibsted Grotesk | `17px` | `22px` | `600` | `0px` |
| `title-md` | Commissioner | `15px` | `20px` | `600` | `0px` |
| `body-lg` | Commissioner | `15px` | `22px` | `500` | `0px` |
| `body-md` | Commissioner | `13px` | `18px` | `400` | `0px` |
| `label-lg` | Commissioner | `14px` | `18px` | `600` | `0.1px` |
| `label-md` | Commissioner | `12px` | `16px` | `600` | `0.2px` |
| `label-sm` | Commissioner | `12px` | `14px` | `600` | `0.3px` |
| `mono-xl` | Spline Sans Mono | `40px` | `44px` | `700` | `-0.5px` |
| `mono-xl-mobile` | Spline Sans Mono | `30px` | `34px` | `700` | `-0.25px` |
| `mono-lg` | Spline Sans Mono | `20px` | `24px` | `700` | `0px` |
| `mono-md` | Spline Sans Mono | `14px` | `18px` | `600` | `0px` |
| `mono-sm` | Spline Sans Mono | `12px` | `16px` | `500` | `0px` |

### 2.3 Spacing, Radii, Elevation & Motion

**Compact Spacing Scale (~20% tighter vertical rhythm):**
- `gutter-xs`: `4px` · `gutter-sm`: `8px` · `gutter-md`: `10px` · `gutter-lg`: `14px` · `gutter-xl`: `18px`
- `section`: `16px` · `page-margin`: `16px` (single-column fluid grid on `390×844` baseline)
- List rows, set rows, and section headers use tight vertical padding (`8px–10px`) so noticeably more exercises and sets fit on screen without excessive scrolling.

**Border Radii:**
- `sm`: `6px` · `DEFAULT`: `8px` · `md`: `10px` · `lg`: `14px` · `xl`: `18px` · `full`: `9999px`
- Rule: nested corners step down (`inner = outer - padding`).

**Elevation & Depth (No Soft Shadows / No Blur):**
- Soft drop shadows wash out in direct sunlight. Separate layers strictly using neutral graphite tonal surfaces + `1px` `outline-variant` (`#333A45`) borders.
- Do **not** use `backdrop-blur` on sticky headers, timer bars, or bottom navigation so text stays razor-sharp outdoors.
  - Base Canvas: `surface` (`#111317`)
  - Primary Cards & Exercise Rows: `surface-container` (`#1F2329`) + `1px` `outline-variant`
  - Active Focus Cards (Current Exercise, Rest Timer): `surface-container-high` (`#272C34`) + `primary` or `outline` border emphasis
  - Sticky Bars & Bottom Nav: `surface-container-low` (`#181B20`) + top `1px` `outline-variant` divider

**Motion (Crisp & Mechanical — No Decorative Loops):**
- `tap-feedback`: `90ms`, `ease-out`
- `surface-enter`: `180ms`, `cubic-bezier(0.2, 0, 0, 1)`
- `surface-exit`: `120ms`, `cubic-bezier(0.3, 0, 1, 1)`

---

## 3. Mid-Workout Ergonomics & Accessibility Rules

1. **Compact Rows, Thumb-Safe Primary Controls (`44px–48px`):** Primary interactive controls (set completion toggles, `+15s` / `Skip` timer buttons, bottom navigation tabs, and primary CTAs) maintain `44px–48px` height (`min-h-11` / `min-h-12`). Secondary/display-only rows stay compact (`8px–10px` vertical padding) to maximize visible density on `390×844`.
2. **Thumb-Zone Priority:** Primary actions (`Start Session`, rest timer `+15s`/`Skip`, active set toggle, `Add extra exercise`) sit in the lower two-thirds of the viewport for one-handed park/gym use.
3. **Zero-Friction Logging (Minimal Typing):** Pre-fill sets from the planned routine or last performed session; prefer `1`-tap complete and `-`/`+` steppers over opening the mobile keyboard.
4. **Outdoor Readability:** Enforce dark-mode default with `#F1F5F9` on `#111317`/`#1F2329` and `#00363E` on `#22D3EE`; never drop text below `12px`; avoid translucent blurs and low-contrast muted labels.
5. **Wall-Clock Timers (Drift-Safe):** Rest countdowns and isometric hold stopwatches MUST compute remaining/elapsed time from `Date.now()` timestamps (never decrementing `setInterval` ticks) so screen locks and Android Chrome background throttling never lose accuracy. Request Web Wake Lock (`navigator.wakeLock`) when a session or timer is active where supported.
6. **Unilateral L/R (`OS`) Inputs:** For unilateral exercises (`reps_unilateral`, `hold_unilateral`), render clear side-by-side `L` and `R` numeric pills inside `SetRow` so both sides are logged in one glance (`11 L` / `11 R`), matching Calistree's `OS` (*Other Side*) fields.
7. **Modifier Chips:** Added weight (`+6 kg`, `+12 kg`), band assistance, elevation/length (`0.47 m`), tempo, RPE, and eccentric (`Ecc`) flags render as compact removable chips attached to the set or routine item — never as separate duplicate exercises.
8. **Special Status Badges:**
   - `PR` badge: `pr-gold` (`#FBBF24`) / `on-pr-gold` (`#1C1400`) pill, reserved strictly for personal records.
   - `imported_placeholder` badge: neutral/amber outlined pill indicating an unmapped imported exercise pending review or merge (M4).
   - Offline / Pending Sync badge: subtle header pill in `secondary-container` (`Offline · Draft saved` / `Queued: N`) so the athlete always knows logs are safe in `IndexedDB`.

### Voice & Formatting Conventions
- Tone: direct, calm, athletic — zero hype or motivational fluff.
- Casing: Title Case for screen titles and CTAs (`Start Session`, `New Custom Exercise`); uppercase compact badges for section/status tags (`MAIN`, `WARM-UP`, `COOLDOWN`, `PR`).
- Terminology: `Session` (instance), `Routine` (template), `Set`, `Reps`, `Hold`, `L/R`.
- Numbers: always `font-mono tabular-nums`. Durations `MM:SS` (`34:12`, `01:45`) or seconds (`20s`, `60s`); loads `+6 kg`, `+12 kg`; prescriptions `3×10`, `3×20s`, `3×11 L/R`.

---

## 4. Core UI Primitives Inventory

Reuse these shared primitives across all screens in `frontend/src/components/` rather than creating one-off styles:

| Primitive | Purpose & Required States |
| :--- | :--- |
| **`AppShell` / `BottomNav`** | Single-column `max-w-md` centered shell (`bg-surface`), optional sticky header, optional offline status banner, optional docked `ActiveSessionMiniBar` (when a session is active), and fixed 4-tab bottom nav (`Home`, `Routines`, `Exercises`, `History`; `min-h-11`/`min-h-12` each, solid `surface-container-low` surface, top `1px` border). Add extra bottom scroll padding whenever `ActiveSessionMiniBar` is mounted so the last card clears both bars. |
| **`ActiveSessionMiniBar`** | Slim sticky bar (`min-h-12` / `48px`, solid `surface-container-high`, Electric Cyan live dot + accent border, no backdrop blur) docked directly above `BottomNav` across all 4 top-level tabs whenever a workout session is active. Displays live indicator dot, session title + current exercise (`Push & Skills · Archer Pushup`), wall-clock elapsed time (`34:12`), live rest countdown pill (`01:45`), and an expand chevron (`expand_less`) to reopen the focused player. |
| **`Button`** | Variants: `primary` (Electric Cyan, `#00363E` ink), `secondary` (`surface-container-high` + `outline-variant`), `ghost`, `destructive` (`error`), `icon` (`>= 44–48px`). Tactile `90ms` active scale/tint feedback. |
| **`Chip` / `FilterPill`** | Full pill (`rounded-full`) for movement-family/equipment filters, weekday tags (`Mon`, `Thu`), measurement badges (`Reps`, `Hold`, `L/R`), and modifier chips (`+Weight`, `+6 kg`, `Band`, `Ecc`, `Skipped`). Active state uses `primary-container` / `primary` border. |
| **`SectionHeader`** | Uppercase compact section label (`WARM-UP`, `MAIN`, `COOLDOWN`) with optional item count or action button; consistent `16px` top spacing. |
| **`ExerciseRow`** | Compact scannable list row (`surface-container`, `1px` border, `rounded-lg`, `8px–10px` vertical padding) displaying name, UTF-8 alias subtitle (if any), movement family, measurement badge (`Reps`/`Hold`/`L/R`), difficulty, optional `imported_placeholder` badge, progression strip preview, and trailing action (reorder handle or chevron). |
| **`SetRow`** | Compact active workout row supporting `reps`, `hold_seconds`, `duration_seconds`, unilateral `L`/`R`, `weight_kg`, `length_m`, `is_eccentric`, `is_skipped`, and `is_completed`. Includes large `44px–48px` one-tap completion toggle (`primary` fill when done) and inline `-`/`+` numeric adjustment sheet/stepper trigger. |
| **`TimerBar`** | Prominent focus card (`surface-container-high`, `tabular-nums` `mono-xl-mobile`/`mono-lg` in `secondary`/`primary`) for wall-clock rest countdown (`01:45`) and isometric hold stopwatch, with `44px–48px` `+15s`, `Pause/Resume`, and `Skip` controls. |
| **`MetricStrip`** | Compact 3-column summary row (`surface-container`, `tabular-nums` `mono-lg` value + `label-sm` caption) used on `Home` (Sessions, Sets, Time) and progress summaries. |
| **`ProgressionStrip`** | Compact inline trail (`Pushup → Diamond → Archer → One-Arm`) highlighting current node and indicating regressions/progressions; evolves into the interactive DAG tree in M4. |
| **`EmptyState`** | Clear message, optional concise hint, and single primary CTA (used for empty search, no routines, no history yet). |
| **`BottomSheet` / `Modal`** | Thumb-reachable sheet (`surface-container-high`, `rounded-t-xl`) for `Swap progression`, `Add extra exercise`, modifier editor (`+Weight`, `Band`, `Ecc`, `RPE`, `Notes`), and `New Custom Exercise`. |

---

## 5. Key Screen Flows & Wireframe Specs

The 4 top-level tabs (`Home` · `Routines` · `Exercises` · `History`) share the persistent bottom navigation bar and show `ActiveSessionMiniBar` docked directly above it whenever a session is active. `Active Workout Player` opens as a focused full-screen view (no bottom nav) and minimizes back into the mini-bar via its top-left chevron. All screens adhere to compact `390×844` mobile-first ergonomics (centered on desktop/tablet viewports).

### 5.1 Home — Main Summary (`Home` tab — default landing screen)
- **Header:** Brand title `Kinesis`, current week badge, and compact 7-day consistency dots (`M T W T F S S` showing completed days).
- **Today's Routine Card:** Highlighted card (`Upper Pull & Dips · Mon & Thu · 5 exercises`) with prominent `Start Session` CTA (`primary`) and subtle `Ad-hoc session` action (launches `Active Workout Player`).
- **Weekly Summary (`MetricStrip`):** Compact 3-metric overview (`3` Sessions · `48` Sets · `2h 15m` Time, `tabular-nums`).
- **Active Skills / Key Progressions:** Compact summary list showing top movements in progress (`Tuck Planche · 15s hold`, `Archer Pushup · 3×11 L/R`, `Weighted Chinup · 3×10 · +6 kg`).
- **Last Session Card:** Compact recap of the most recent completed workout (`Push & Skills · Yesterday · 54m · 1 PR`) linking to session detail in History.
- **Active Session State:** When a session is running in the background, `ActiveSessionMiniBar` docks above the 4-tab bottom nav (with bottom scroll clearance).

### 5.2 Active Workout Player (Focused Full-Screen View — launched from `Home` / `Routines` / `ActiveSessionMiniBar`)
- **Navigation Pattern:** No bottom navigation bar (reclaims ~64px of vertical space for sets, rest timer, and `Add extra exercise`). Top-left **minimize chevron** (`expand_more`, `>= 44×44px`) collapses the player back into `ActiveSessionMiniBar` without ending or pausing the session.
- **Header:** Minimize chevron, session title (`Push & Skills`), live wall-clock elapsed time (`34:12`, `mono-md`), pause toggle, offline draft indicator, and `Finish` action.
- **Focus Card (`MAIN`):** Section badge (`MAIN`), current exercise name (`Archer Pushup`), `Swap progression` trigger (opens bottom sheet with regressions/progressions for 1-tap mid-workout swap without mutating the routine), and `Last time: 3×11 L/R` cue.
- **Set List:** Compact `SetRow` cards showing completed sets (Electric Cyan toggle check) vs. pending sets, unilateral `11 L` / `11 R` inputs, optional `+Weight` modifier chip, and tap-to-edit extras (band, tempo, RPE, eccentric, skip).
- **Rest Timer Bar:** Sticky prominent countdown (`01:45`, `tabular-nums`) with `+15s` and `Skip` controls (`44px–48px`).
- **Footer Action:** Full-width `Add extra exercise` button (adds ad-hoc exercise to the current session only).

### 5.3 Routine Builder / Detail (`Routines` tab)
- **Header:** Routine title (`Upper Pull & Dips`), scheduled weekday pills (`Mon · Thu`), edit/archive/duplicate menu.
- **Grouped Sections:** Compact ordered sections (`Warm-up`, `Main`, `Cooldown`) using `SectionHeader`.
- **Planned Items:** Compact `ExerciseRow` cards showing prescription (`Wall Pushup · 1×30`, `Pullup · 3×10 · +6 kg`, `Single Bar Dip · 3×20 · +12 kg`, `Parallettes L-sit · 3×20s`, `Prayer Stretch · 1×60s`), rest timer badge, drag/reorder handle, and tap-to-edit targets.
- **Sticky Primary CTA:** `Start Session` button (`primary` Electric Cyan) launching a fresh session instance without mutating the routine.

### 5.4 Exercise Library & Detail (`Exercises` tab)
- **Search & Filters:** High-contrast search bar (matches `name`, `aliases`, UTF-8 custom names) plus horizontally scrollable filter chips (`All`, `Push`, `Pull`, `Legs`, `Core`, `Skills`, `Cardio`, `Mobility`, `Parallettes`, `Bar`).
- **Exercise List:** Compact `ExerciseRow` cards with movement family, measurement badge (`Reps`, `Hold`, `L/R`), difficulty level, `ProgressionStrip` preview (`Pushup → Diamond → Archer → One-Arm`), and `imported_placeholder` badge when unmapped.
- **Action:** `New Custom Exercise` button opening creation sheet/form.
- **Detail Sub-View (to build in `T-014`):** Form cues checklist, media slot (public-domain/SVG animation + non-publishable personal YouTube reference link), ordered regressions/progressions, and per-exercise history link.

### 5.5 Workout History & Exercise Progress (`History` tab)
- **Header:** Title + `Data / Import` button (navigates to Data Management for Calistree JSON dry-run import + Kinesis backup export/restore — `T-020`).
- **Progress Summary Card:** Compact trend card highlighting per-exercise progression (`Tuck Planche` hold trend in seconds / `Pullup` reps + weight trend) with `tabular-nums` deltas.
- **Session Log:** Chronological compact completed session cards showing date, session title, duration, total sets, and `PR` highlight badges (`pr-gold`). Tapping opens read-only session detail with full sets and notes.

### 5.6 Data Management & Calistree Import (Secondary Flow — `T-020`)
- Accessible from `History` header (`Data / Import`).
- Two stacked cards:
  1. **Calistree JSON Import:** File picker → dry-run preview summary (sessions count, skipped empty items, mapped exercises, unmapped warnings creating `imported_placeholder`) → explicit confirm import.
  2. **Kinesis Backup & Restore:** One-tap schema-versioned JSON download + JSON restore upload with validation summary.

### 5.7 Future Bottom Sheets (Candidate Follow-Up Explorations)
- `Swap progression` bottom sheet (regressions / variations / progressions with quick equipment filter).
- `New Custom Exercise` bottom sheet (name, movement family, measurement type, default equipment, form cues).
- Active set modifier sheet (`+Weight`, `Band assistance`, `Elevation m`, `Tempo`, `RPE`, `Eccentric`, `Skip`, `Notes`).
