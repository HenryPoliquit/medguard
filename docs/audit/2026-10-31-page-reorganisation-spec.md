# Page reorganisation: each page does one job (spec, 2026-10-31)

Status: written 2026-10-31 for the owner's approval. Nothing is built until it is approved.

## Why

Owner, 2026-10-31: "a lot of the pages do too much that it is confusing." The page audit (`docs/audit/2026-10-31-page-audit.md`) found where: three pages answer "what is this medicine?", the menu has no order of importance, a medicine page shows everything at once, and the Medicines list opens with 47 filter buttons. The owner confirmed it matches what they felt.

The pharmacists' demo is on **14 November 2026**. The goal is that a pharmacist at the demo never wonders which page to use.

## Goals

1. Every page has one job, and its first screen says what that job is.
2. The menu puts what you came to do first and groups the rest.
3. A medicine page reads as a summary first, with the long lists behind headings you can jump to.
4. Fix the two bugs the audit found.

## Non-goals (after the demo, owner-agreed)

- **The name a medicine page is titled by** ("Acetaminophen", not Paracetamol). It needs a rule for which name every page shows a medicine by, which is bigger than one title.
- **Saying which registration is the tablet** on the brand page. It may need the form stored with each registration; not checked.
- **Where the safety note sits** on each page.
- Check, Ask and My list stay as they are, apart from the Check bug. About, Contact, Privacy, Terms, Sign in and Create an account are untouched. No data, schema or API change.

## Anti-goals: a failure even if it works

- **Information disappears.** Everything a page shows now is still reachable from it, folded or behind a heading if not on the first screen. Moving is fine; dropping is not.
- **A picking field navigates away.** Compare's two fields, Check's slots and My list's field pick a medicine for the page they are on. Only a field whose job is finding a medicine (Home, Medicines) opens a page.
- Any rule in CLAUDE.md bends: public pages show identity only, never interactions; `--sev-*` colours only on findings; never "discontinued" or "removed"; never "registered" for the US; the spacing scale.

## Decisions

### Order of work (owner-agreed)

1. The brand page (`feature/phfda-leaflets`, built and committed) goes into develop first, since this builds on it.
2. This reorganisation.
3. The formulary record and its Formulary page, in the new menu. If time runs short, it is what slips past the demo.

One release before the demo: Cloud SQL rebuilt and fingerprinted equal to local (for the brand page's table), then the API, then the website.

### The menu (owner-agreed: grouped)

Two groups and the account, set apart visually. A professional's tools come first.

| Signed in as | Tools | Reference | Right |
|---|---|---|---|
| a professional | Check, Ask | Medicines, Compare | Account menu |
| a patient | My list | Medicines, Compare | Account menu |
| signed out | (none) | Medicines, Compare | Sign in |

Home leaves the menu: the logo is the way home, and the footer keeps its Home link. The Formulary page joins the Reference group when it is built (formulary project), so the group then reads Medicines, Formulary, Compare.

*My calls:* the account menu holds Account and Sign out, and Admin for the administrator, with the waiting-applications count on the account menu's own label so it stays visible. On a phone, the drawer shows the same groups under small headings.

### Home (owner-agreed: a search box, with the professional's button beside it)

A search box under the title, behaving exactly as the Medicines search does now: a medicine opens its page, a brand opens its brand page, a combination name opens its first ingredient's page, and a brand MedGuard holds back is shown as held back with its reason. One component used by both pages, not a copy. Beside it, the button for the signed-in tier (Check for a professional, My list for a patient); signed out, no button. The "Signed in" dot goes.

### Compare (owner-agreed: it compares two)

The page's job becomes putting two medicines side by side. Its heading and lede say so; its example chips become pairs, each side one product everywhere (CLAUDE.md: Compare's chips must each be one product everywhere). Each card's link to the brand or medicine page is a visible link under the card's name, not a footnote.

*My call:* with only one medicine picked, Compare still shows its card. It is half of the comparison while the second is being typed, and blanking it would make the page jump. The overlap is removed at the entrances instead: Home and Medicines send a single lookup to the medicine or brand page, and Compare asks for a second medicine.

### The Medicines list (owner-agreed: search first; letter and body system as one choice)

The search box comes first, full width. The country buttons stay. "First letter" and "By body system" become one "Browse by" choice between the two, showing only the chosen one's buttons, letter first.

### A medicine page (owner-agreed: summary first, lists behind headings)

The first screen is the summary: the name, its other names, **one** drug class (the display class, `drugs.class_atc`) with "+N more" opening the rest, the formulary line, the country buttons and the supply class in that country. Then a row of links to jump down the page.

*My call on the jump row:* for a medicine with one section it lists Forms and strengths, Brands (with the count) and Combinations (with the count). For a medicine DDInter lists by route, it lists the sections instead ("On the skin", "In the eye"). Each section keeps its own counts, forms, brands and combinations, since those are that route's own; what changes is that the reader can see the sections exist from the first screen. The plain section's heading must not repeat the page title (Hydrocortisone's page now has an H1 and an H2 both reading "Hydrocortisone"), and must not name a route the data does not state; the builder proposes the words.

### The two bugs

- **Check:** a pasted name keeps the name it was found by, with the reference name beneath, as a picked one does (CLAUDE.md, A3). Pasting "Aspirin" fills the slot as Aspirin, not "Acetylsalicylic acid". `slotFromParsed` in `util/selection.js` gives a drug row no label today.
- **Compare:** a name matching several products shows in the amber `.warn-strip`, not the red `.error-strip`: red is for a request that failed. A failed request stays red.

## Constraints

- Tests first for every behaviour change; web suite, lint and build pass. Tests pin the menu per tier, the Home search's destinations, Compare's pairs, the Browse-by choice, the medicine page's summary and jump row, and both bugs.
- Works at 390 px wide with no sideways scroll.
- Ready with room for the formulary record and the release before 14 November.

## Left to the builder

The visual treatment of the menu groups and the jump row (within the tokens and the spacing scale), the example pairs, the plain route section's heading words, the shared search component's name, and how "+N more" opens.
