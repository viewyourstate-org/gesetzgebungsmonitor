# Accessibility

`/ueber#a11y` promises WCAG 2.2 AA and aims for AAA. This file says how the
promise is held: what a program checks and when, and what only a person can
check. The design rules themselves are in `docs/decisions/ui.md`, „Design and
accessibility".

## Three layers

| Layer | What it sees | When |
|---|---|---|
| `eslint.config.mjs`, `begut/accessibility` | What a template gives away unrendered: a label, an `alt`, a click without a key | While writing, and on every push |
| `tests/contrast.test.ts`, `tests/a11y.test.ts` | Every colour token on every ground it stands on (7:1 for text, 3:1 for marks); every page has an address in the browser check | On every push |
| `pnpm ci:a11y` | Every page of the built site in Chrome, at 1280, 390 and 320 px | Before every merge that changes a page (skill `ship`), and on GitHub at every push to `main` that changes more than docs (`ssr-smoke.yml`) |

Nothing has to be remembered for new code. The browser check finds what opens,
what takes the focus and what moves from the markup, so a new component is
checked where it stands. A new page without an address in
`scripts/lib/a11yPages.ts` and a new colour without a role in the contrast
test turn `pnpm test` red. And each whole run puts faults into a page, one for
each check of ours and each rule of axe we switched on
(`scripts/lib/a11yFaults.ts`), and is red if one goes unseen.

While building: `pnpm ci:a11y --base=http://localhost:3000 --page=/bund`.

### What the browser check holds

- **AA:** all of axe's rules, as the page loads and with everything opened;
  at 1280 and 320 px the Tab key reaches every control, is never held and
  shows a ring nothing cuts off or covers, at 1280 px with everything opened
  too (2.1.1, 2.1.2, 2.4.7, 2.4.11); the skip link comes first
  (2.4.1); a dialog or menu takes the focus and gives it back (2.4.3); no
  sideways scrolling at 320 px, which is a zoom of 400 % (1.4.10), there with
  a wide font, since a reader's system font can be wider than ours; nothing is
  cut off with wider text spacing (1.4.12); targets of 24 px (2.5.8); a change
  of page is announced (4.1.3).
- **AAA, because the site meets it:** contrast of 7:1 (1.4.6), the control
  with the focus covered nowhere (2.4.12), a focus ring of 2 px (2.4.13; its
  3:1 is the contrast test's), no motion for those who asked for none (2.3.3).
- **Our own:** controls of 36 px with a mouse and 44 px on touch.

### A finding

Fix it. What cannot be fixed at once gets a line in
`scripts/lib/a11yKnown.ts`, with its day and its reason, for that one element;
the run turns red again when the line is no longer needed. An AA gap that
stays open for longer than a few days goes to the maintainer: it is mended, or
the sentence on `/ueber#a11y` changes.

### AAA the site does not meet

- **2.5.5**, targets of 44 px with a mouse: decided against
  (`docs/decisions/ui.md`).
- **2.4.9**, a link that says by itself where it leads: in a table of documents
  or speeches „Text" and „Video" need their row (2.4.4, the A criterion, holds).
- **3.1.5**, reading level: laws and their summaries are not in plain
  language.
- **1.4.8**, how a block of text looks: the reader's own colours come from
  forced colours and the browser's settings, the site has no switch; and some
  lines hold up to some 100 characters, more than the 80 it asks for.

## What only a person can check

A program finds a missing name, not a wrong one. No independent audit and no
test with people who use assistive technology has taken place yet
(02.01.2027). For a new kind of control or page, and before either of them:

1. **Keyboard:** from a list to the form at Parliament without a mouse. Does
   the order make sense, and is it clear where one stands?
2. **Names and headings:** does each say what it is, heard without the page
   around it?
3. **A page that changes:** filter a list, open a section that loads late. Is
   it said, once, and no more than needed?
4. **Forced colours** (Windows contrast themes; DevTools → Rendering →
   „forced-colors"): is every icon, bar and mark still there, and the chosen
   tab still told apart? `main.css` gives icons, fills and SVGs the reader's
   colours by class and token; a shape with a colour of its own is not
   covered.
5. **Zoom:** 200 %, and text alone enlarged.
6. **A screen reader:** the list below.

### The last pass

01.01.2027, in Chrome, without a screen reader.

- Keyboard: 22 stops from the skip link to the first draft of
  `/bund/entwuerfe` (subscriptions, filters, search, sorting). On the page of
  a Vorlage the first stop is the way back to the list, the tenth the form at
  Parliament.
- Zoom of 200 %: the homepage, the list and a draft's page stand in one column
  with nothing cut off. Text alone enlarged was not tried.
- Changes on the page: the filtered count, the loaded comparison and the new
  page's title are each announced.
- Forced colours: icons, the edges of fields and buttons, the boxes of
  `/vision/luecken` and the bars of `/zahlen` were missing, and every tab
  looked chosen. Fixed in `main.css`, `ListTabs.vue` and `AppHeader.vue`.
- The failure page (`app/error.vue`, a 500) is reached by no address, so the
  browser check does not open it. By hand: no finding, and it has a `<main>`.

### To hear with a screen reader

Open until someone has listened. VoiceOver starts with Cmd+F5; VO is
Ctrl+Option.

| Where | How | What should be heard |
|---|---|---|
| `/bund/entwuerfe` | Tab to „Stellungnahme möglich", Space | The button as pressed, then the new number of entries, once |
| the same list | VO+Right through two rows | Title, kind, Stellungnahmen and state; the station as a word, not the dots |
| the same list | Enter on a draft | The new page's title; once, or again with every change on the page? |
| `/suche` | type „klima", wait | The number of results, once; not the page's title with each letter |
| `/bund/entwuerfe/XXVII/95#textvergleich` | open „Z 1", read its text | „gestrichen … Ende gestrichen", „eingefügt … Ende eingefügt"; still bearable over a whole Paragraph? |
| the same page | VO+U, headings | The stations in order, none twice |
| `/rechtslage`, both tables | VO+arrows through the row of Wien | The column's and the Land's name with each cell |
| `/wege` | through one row of the table | For each station what is possible there, and „entfällt" where there is none |
| `/feedback`, the form | send it empty | The error, and the focus in the field it is about |
