# MOBILE-DESIGN.md — My Library

## App Read
- **Kind:** Personal Book Catalog, Shelf Organizer, Soft-Copy Reader (PDF/EPUB), & Reading Analytics App.
- **Audience:** Single-user collector managing 1,200+ physical & digital books (Bengali + English).
- **Platform Posture:** Android-first Expo React Native (`~58.1.1`) with clean iOS parity, Light + Dark modes from day one, and user-selectable accent themes (`THEME_COLORS`).
- **Dials:** Density = Medium-Compact (catalog efficiency without clutter); Motion = Restraint + Expressive spring feedback on floating controls; Craft = Crisp editorial hierarchy with warm status accents.

## Nav Read
- **Bottom Tabs (5, preserved):** `Library | Shelves | Reports | Activity | Settings`
- **Stack Routes (preserved):** `MainTabs`, `BookDetail`, `BookForm`, `BookReader`
- **Modals:** Full-screen `slide` modals for long searchable lists (`SearchableSelectModal`, `CloudSearch`, `StatDetail`); centered `fade` dialogs for short confirmations/inputs.

## Design System (Approved SAFE / RISK)
- **Token Files:**
  - Colors & Themes: `src/theme/colors.ts` (`THEME_COLORS`, `lightTheme`, `darkTheme`, `buildTheme`) + `src/context/ThemeContext.tsx`
  - Spacing, Radius, Typography, Elevation, Touch: `src/theme/tokens.ts` (`SPACING`, `RADIUS`, `TYPOGRAPHY`, `ELEVATION`, `TOUCH`)

### SAFE Choices
- System typography with explicit `TYPOGRAPHY` scale (`10`–`24`) and readable line heights.
- Slate neutral ramp (`#F8FAFC` / `#FFFFFF` light; `#0F172A` / `#1E293B` dark) with 1px semantic borders (`theme.border`).
- Minimum `44x44` touch targets / `TOUCH.hitSlop` on all icon buttons.

### RISKS (Deliberate Departures)
1. **RISK:** Signature curved `heroBanner` (`RADIUS.hero = 26`) with overlapping floating search/tab cards (`marginTop: -44`).  
   **gain:** Strong visual continuity across all 5 main tabs.  
   **cost:** Every top tab screen must pair `heroBanner` height (`130 + insets.top`) with matching overlap offset so content never clips.
2. **RISK:** User-selectable 8-accent theme system (`Indigo` through `Slate`) persisted in SQLite.  
   **gain:** Personalization without breaking contrast across light & dark modes.  
   **cost:** Screens must never hardcode accent hexes; all primary/tint colors must read from `useTheme().theme`.
3. **RISK:** Elevated floating active tab pill (`marginTop: -18`, `44x44` circle) + draggable edge-snapping `FloatingScrollTopButton`.  
   **gain:** Quick one-handed navigation in a 1,200+ book catalog.  
   **cost:** Bottom `paddingBottom: 90` must be preserved on scrollable lists so the last item isn't covered.
