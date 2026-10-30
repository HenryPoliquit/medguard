# Page audit: how the website arranges information (2026-10-31)

Owner, 2026-10-31: "a lot of the pages do too much that it is confusing … check all the pages first and do an audit." This is that audit. It looks at what each page is for and what it shows, not at the data. Nothing has been changed.

Walked locally on `feature/phfda-leaflets` (brand page included), signed in as the demo professional, at desktop width and at phone width (390 px) for one medicine page. Not walked: Sign in, Create an account and Admin (the browser was signed in, and not as the administrator); Privacy and Terms (legal text, nothing to arrange).

## The pages

| Page | Who | What it is for | Measured |
|---|---|---|---|
| Home `/` | everyone | says what MedGuard is | one button, "Open the checker"; three cards; no search |
| Compare `/compare` | everyone | is A the same medicine as B? Also: what is in A? | one or two product cards and a verdict |
| Medicines `/medicines` | everyone | browse or find a medicine or brand | 4 country, 27 letter and 16 body-system buttons, a search box; 100 rows a page; 11,362 px tall |
| A medicine `/medicines/:key` | everyone | everything about one medicine | Acetaminophen 3,713 px tall; Hydrocortisone 4,723 px at phone width |
| A brand `/brands/:id` | everyone | one product and its registrations | 4Fever: four registrations, seven rows each, 2,073 px |
| Check `/check` | professionals | check medicines together | inputs left, findings right |
| Ask `/ask` | professionals | a question answered from lookups | one box |
| My list `/dashboard` | patients | their own medicines, checked | one box and the findings |
| Account `/account` | signed in | professional access, delete the account | short |
| About, Contact, Privacy, Terms | everyone | reading pages | About 3,078 px |

Menu for a signed-in professional: Home, Compare, Medicines, Check, Ask, Account, Sign out (seven). A Formulary page would make eight.

## Findings, most important first

### 1. Three pages answer "what is this medicine?"

Compare, the medicine page and the brand page each show a medicine's active ingredient, its class, the formulary line and its forms and strengths. Typing "Biogesic" into Compare gives a card that is most of Biogesic's brand page; typing it into the Medicines search opens the paracetamol page. Someone who wants to know what a box contains has three places to go and no reason to pick one over another.

Suggestion: one lookup, one destination. A medicine name opens the medicine page, a brand opens the brand page, from any search box. Compare does only what its title asks, two medicines side by side, and its cards link to the brand and medicine pages instead of repeating them.

### 2. The menu has no order of importance and mixes two audiences

Public pages (Compare, Medicines) come before the professional's main tool (Check), and Home is a menu item as well as the logo. Account and Sign out are two separate items.

Suggestion: group it. The reference pages (Medicines, Formulary, Compare) together; the professional tools (Check, Ask) together, first for a professional; Account and Sign out under one account item. Home stays on the logo.

### 3. A medicine page shows everything at once

Top to bottom, the paracetamol page shows its other names, its classes, the formulary line, the country buttons, the supply class, two counts, a forms table, 20 of 414 brands with a filter, and 20 of 371 combinations. A medicine DDInter lists by route repeats all of that per route: Hydrocortisone has three sections ("Hydrocortisone", "On the skin", "In the eye") and lists nine drug classes before any of them, so on a phone the first product is a screen and a half down.

Suggestion: a short summary first (what it is, formulary, supply class in the chosen country, how many products), then the long lists behind headings you can jump to (Forms, Brands, Combinations), and a route section as one of those jumps rather than a repeat of the whole page. One class shown, with "+8 more".

### 4. The page title is the American name

The page is titled "Acetaminophen", with "Also known as Paracetamol" beneath; Compare's card says "acetaminophen" in lower case. For a Philippine pharmacist the medicine is paracetamol, which is also what the formulary and the FDA register call it. (Content, not layout, but it is the first thing on the page.)

### 5. The brand page lists registrations without saying what each one is

4Fever has four Philippine registrations, each a block of seven rows (number, issued, valid until, application, manufacturer, made in, packaging). None says whether it is the tablet or the suspension, so the reader cannot match a registration to the box in hand without reading the packaging line.

Suggestion: one line per registration with its form and strength and its number; the rest of its record opens beneath.

### 6. The Medicines list opens with 47 filter buttons

Country, first letter and body system are three blocks of buttons above the list, and the list shows 100 medicines a page. The search box, which is what most visitors want, sits beside them as an equal.

Suggestion: the search first and largest. Country stays. Letter and body system become one "Browse by" choice.

### 7. Home does not lead anywhere for most visitors

Its one button, "Open the checker", is for professionals. A member of the public, who can use Compare and Medicines, is not offered either, and there is no search. Beside the button is a "Signed in" dot, which says nothing the menu does not.

Suggestion: a search box on Home that opens the medicine or brand page, and the professional's button beside it.

### 8. The safety note moves around

The "This tells you what a medicine is…" note is at the top of Compare and Medicines and at the bottom of the medicine and brand pages; Check's note is at the top of its left column. Minor, but one place on every page reads as one rule.

## Found along the way (not layout)

- **Check: a pasted "Aspirin" is filled as "Acetylsalicylic acid"**, while a pasted "Biogesic" stays "Biogesic". The rule is to show the name a medicine was found by (CLAUDE.md, A3, 2026-10-11).
- **Compare: a name that matches several products ("Neozep") is shown in the red failure strip.** Red is for a request that failed; Check shows the same case in amber, which is right.

## Not covered

What happens on Sign in and Create an account, and the Admin page. Where the new Formulary page goes depends on finding 2.
