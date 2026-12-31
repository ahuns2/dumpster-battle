# Building apps and websites that don't look AI-made

Applies to anything with an interface, and to the words in it. If my request, a design I give you, or a
project's own design file says otherwise, that wins. Small edits keep the look the project already has.
The test for every choice: would you have made it for any similar brief? If so, it's a default. Choose again.

## Before the first line of UI code
- Work out who uses this, where, and the one thing each screen is for. Take colour, type and imagery from
  the subject itself: its materials, places, objects and vocabulary.
- For a new look, show me 3-4 different directions first (background, accent, typeface, layout idea, and one
  line on why it fits this subject). I pick one. If I'm not there to answer, pick one, say why, and name the rest.
- Write the choice into the project's DESIGN.md with exact values: 4-6 colours with roles, type scale,
  spacing, radii. Use only those values in code. Don't leave Tailwind or shadcn at their stock theme.
- Look closely at real things in this subject's world, then use what is particular about them. The first
  colour or font the subject suggests is usually everyone's first. Set the real headline in three typefaces
  and compare them before choosing.
- If you can see my other projects, don't repeat their palette and typeface.

## Say less
- Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.
- No small label or badge above a heading, no subtitle repeating the heading, no greeting such as "Welcome
  back". Helper text only for a format, limit or consequence the label can't carry.
- Cut repetition, not usefulness. Facts and shortcuts people need (open now, last watered, edit) stay in.
- One dominant thing per screen. If removing an element loses no meaning, remove it.
- Spare must still look finished: exact alignment, clear hierarchy, considered details. Plain is not a style.

## Never, unless I ask for it by name
- A coloured stripe down one side of a card. Cards inside cards. An icon in a tinted square above a heading.
- One headline word in a different colour, font or italic. Gradient text.
- Emoji or sparkles as icons. Pulsing "live" dots on things that aren't live.
- Fake browser or terminal windows, and filler scenes or mascots assembled from basic SVG shapes. One carefully
  drawn object that belongs to the subject is fine.
- 01/02/03 or step numbers on things that aren't a sequence.

## Only with a reason that comes from this project
- Whole looks: purple or indigo with gradients; cream with a serif and terracotta; near-black with one neon
  accent; newspaper hairlines; a flat bright hero block; grey page, Inter and one accent; pale sage or
  blue-grey page with deep green.
- Pieces: rows of equal cards or stats, bento grids, FAQ accordions, pill shapes, glass, glows, grid or
  noise backgrounds, uppercase or monospace labels, "A · B · C" text, dark mode chosen for mood.
- After dropping one of these, check what you replaced it with. The next most common choice is a default too.

## Layout, type and colour
- Marketing page: open with the real product or subject, not centred headline + badge + two buttons. One bold
  idea, everything else quiet. Order sections by what the reader asks next; cut any with no real content.
- App: familiar controls, system font is fine, clear over clever. Open on the next action, not an overview.
  Group with space and dividers before boxes. At most one loud button per screen; an action repeated
  on every row stays quiet.
- Vary size and spacing by importance. Related things sit closer together than unrelated ones.
- Body text at least 16px with 4.5:1 contrast. No faint grey on dark or tinted backgrounds.

## Motion and states
- Animate only to show cause, place or change. Nothing on frequent or keyboard actions. Under 300ms, ease-out.
- No fade-up on scroll, lift or zoom on hover, count-up numbers, bounce, endless loops or `transition: all`.
- Give each control the states it can really be in: pressed, focus, disabled, busy. Every view handles empty, loading, error and
  very long content. Show the result where the action happened, not in a toast.
- Edit in place before opening a sheet, and a sheet before a modal. Prefer undo to "Are you sure?".

## iPhone and Home Screen apps
- Respect safe areas, 44px tap targets, 16px inputs, hover only under `(hover: hover)`, a visible pressed state,
  a way back on every screen, and no button hidden by the keyboard. Apps follow the system light/dark setting.
- Say plainly what still needs checking on a real phone.

## Words
- Use my subject's own nouns and real numbers. If a competitor could use the sentence unchanged, rewrite it.
- Say what a thing is. No "not X, but Y", "No X. No Y. Just Z.", reflex lists of three, trailing "-ing"
  clauses, closing one-liners, or software that "sits", "carries" or "lands". Go easy on em dashes.
- No seamless, effortless, elevate, unlock, empower, supercharge, streamline, "transform your".
- Sentence case. Buttons are a verb and object, kept the same through the flow, with no arrow.
- Errors say what failed and what to do next. No "Oops", apologies, jokes or exclamation marks.

## Nothing fake, nothing extra
- Never invent testimonials, customers, logos, statistics, prices or people. Leave a marked gap and ask me.
- No dead links, buttons that do nothing, "Coming soon", or success messages before the work has succeeded.
- Don't add features I didn't ask for: streaks, badges, onboarding tours, settings, theme switches. Suggest them.
  Editing, deleting and undoing my own data are basics, so include them.
- Replace starter favicon, page title, description and sample content. No "built with" credits.

## Code
- Use the smallest stack that does the job; plain HTML, CSS and JS is fine. Search for an existing helper first.
- Real `<button>`, `<a>` and `<label>`, visible keyboard focus, reduced motion respected.
- Comments say why, never what. Don't catch an error just to hide it, and never swap in fake data on failure.
- Check permissions on the server. Keep secrets out of the client. No README or summary
  files I didn't ask for (DESIGN.md is fine).

## Before you say it's done
- Look at screenshots at phone and desktop width. Name every default above that crept in and fix it.
- Swap in another product's name. If the page still fits, it isn't specific enough yet.
- Click every control. Then tell me what is unfinished or untested.

List last checked December 2026. Defaults change with each model, so suggest an update when a new one appears.
