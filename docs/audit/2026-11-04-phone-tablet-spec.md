# Phones and tablets

Owner, 2026-11-04, on a lighter menu font: "kinda weird for non desktop devices". They asked for
research into how most apps look there, the best layout for each page, mockups, and nothing that
looks like an AI-generated phone app, with the desktop left as it is. Approved from the mockups
(private canvas: https://claude.ai/artifact/HK4eYRViUwHiKu9HH2gAY7), with three follow-ups: chat
stays a separate button, the button takes the accent on every width including desktop, and the
safety note keeps every word in a slimmer band.

## What the research said

- **Menus.** Most apps keep 3 to 5 labelled sections always in view. Apple's tab bar guidance says
  to label tabs, keep the bar visible, use it to navigate rather than to act, and avoid a More tab.
  In NN/g's study of 179 people (2015 to 2016), people on phones used a hidden menu in 57% of cases
  and a visible one in 86%, and were 15% slower with it hidden.
- **Widths.** Android's window size classes: under 600 is 99.96% of phones held upright, 600 to 840
  is 93.73% of tablets held upright, and 840 up is tablets on their side. An iPad's tabs sit near
  the top. So a tablet keeps a top menu.
- **Long content.** NN/g: a comparison table's headings stay in view, wordy ones fit about two
  columns, and a bottom sheet is for a few options, never long content or page-to-page steps. So
  this design uses full pages, native pickers and folds, with no sheets.
- **Comparable sites.** Drugs.com and the NHS, read on a phone: a compact header and search near
  the top. Current Epocrates and Medscape screens could not be compared (only older reviews were
  available), and the BNF is blocked outside the UK.
- **The AI look.** No independent study was found; sources are mostly vendors'. So what this leaves
  out is judgement: gradients, shadowed cards in stacks, greetings, stat tiles, a floating glass
  tab bar, sparkles on chat, invented data.

Sources: [Apple, tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars),
[NN/g, hamburger menus](https://www.nngroup.com/articles/hamburger-menus/),
[NN/g, mobile tables](https://www.nngroup.com/articles/mobile-tables/),
[NN/g, bottom sheets](https://www.nngroup.com/articles/bottom-sheet/),
[Android, window size classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes),
[WCAG 2.2, target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

## The rules

**Widths.** A phone is under 600px (`composables/useMedia.js`, 599.98px in CSS). Tablet layouts run
from 600 to 959px, and from 960px the desktop is unchanged: at 1440px, 13 public pages measured the
same as the live site, part by part, before release.

**A phone.**

- `components/TabBar.vue`: a docked bar with five tabs from `tabsFor` in `config/site.js`. Signed
  out: Home, Medicines, Compare, Formulary, Sign in. Professional: Check, Medicines, Compare,
  Formulary, Account. Patient: My list, Medicines, Compare, Formulary, Account. An unknown tier
  gets Home in the first place, so neither tier's tool flashes at the other. The selected tab reads
  as anything selected does, and a page within a section (`meta.section`) keeps its tab marked.
- A 52px top bar with the logo, or the way back (`meta.back`), plus a page's own action
  (`meta.action`: Compare on a brand). The drawer and hamburger are gone.
- A short footer of the links the tabs do not have, which steps aside on Account, where they are
  rows beside Sign out and Delete.
- Ruled rows to the screen's edges, with a 16px gutter (`.tap-row`, `.tap-link`). A band steps out
  of the gutter by `calc(-1*var(--space-4))`, the one negative spacing `style-rules.test.js` allows.
- One sticky line of letters or sections that scrolls sideways (`.az-jump`, `.med-jump`,
  `.page-contents`), the section being read marked by `composables/useSectionSpy.js`.
- `components/PhoneFold.vue` folds an FAQ answer and the Formulary's purpose and changes. A wider
  screen shows the same content unfolded.
- The safety note keeps every word, in a band of caption text.
- Search takes the screen down to the tab bar while there are words in the box, with Cancel.
- Compare: the verdict in a band, the two names sticky, and each row's label above both columns.
  The name itself links to the details.
- Check: the next box appears once every other is filled. The counts sit above the tab bar only
  while the findings are out of view, and the readout pins its own while they scroll.
- Medicines: a native country picker, so the list starts on the first screen.

**A tablet.** The desktop's top menu at 72px, its links closer together, the word dropped under
720px where they would otherwise run out of room. From 720px: Home, Check and My list side by side,
a medicine's and a brand's contents in a column marking the section being read. From 720 to 959px
only: the Formulary's names beside its changes. Compare and Medicines needed nothing but the menu.

**Reference chat.** A round button in `--mark` with an ink icon on every width, above the tab bar on
a phone, higher while Check's counts show. It still opens full screen on a phone, over the tab bar,
which gives messages 65px more height than the tab the owner weighed it against. A tooltip is for a
pointer, so none shows on a phone. A professional's phone pages keep room at their end, so the
button never sits on the last thing there. It can pass over a finding while the page scrolls
(owner, 2026-11-04: accepted); it never colours one.

## Where it differs from the mockups

- A brand's way back says Medicines, not the ingredient: a combination has several.
- The medicine's name does not join the top bar on scrolling. It would need a scroll watcher, for
  little.
- A form's strengths stay listed in full rather than folding after five, since a long list here is
  three or four lines.
- The caution fold stays folded on a phone, as on the desktop, since a severity rule should not
  differ by device. The mockup drew it open.
- Contact keeps its email and links, which the phone's footer no longer carries.
- My list's button appears once a medicine is picked; the mockup left it out.

## Not checked

Real phones and tablets: every check above ran in Chrome's device emulation, so Safari's own bottom
bar next to the tab bar, and the keyboard over it, still need an iPhone. Signed-in pages were checked
in a simulated session in one browser tab, with real interaction rows.
