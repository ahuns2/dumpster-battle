# Dumpster Battle design

For the DB Committee, on iPhones, planning a volleyball tournament and running it from the gym floor.
Colour comes from the game: the orange of the gym and the kits, plus one jersey colour per team.
The exact values live at the top of `public/app.css`. Use these and nothing else.

## Colour (light / dark)
| Role | Name | Light | Dark |
|---|---|---|---|
| Background | `--bg` | #ffffff | #0d0d0f |
| Text | `--ink` | #131316 | #f3f2f0 |
| Supporting text | `--mute` | #66656d | #9b9aa1 |
| Fields and quiet buttons | `--fill` | #f2f1f3 | #1b1b1f |
| Main action, one per screen | `--orange` | #f26a1b | #f26a1b |
| Links and highlights | `--link` | #b5450a | #ff8a45 |

- Answers: yes `--yes`, asked `--ask`, no `--no`. Never used for anything else.
- Teams: jersey 1 orange, 2 red, 3 blue, 4 green, then purple, yellow, teal and pink (`--t1` to `--t8`).
  Past tournaments show "Team 1" with no jersey.
- Text on orange is #140a04.
- The app follows the phone's light or dark setting. People can override it.

## Type
Archivo for headings, names of things and numbers. The system font for everything you read.

| Size | Use |
|---|---|
| 88 | The number who said yes |
| 46 | A score being entered |
| 23 | Results and empty screens |
| 21 | Screen and sheet titles |
| 18 | Section headings |
| 17 | Names and body text |
| 16 | Supporting text, labels, buttons |
| 14 | Names and captions in tight grids: team board, photo grids, bracket |
| 13 | Tab bar only |

Initials inside a photo square scale with the square. Names wrap. The team board and bracket use first names,
with a last initial when two people in the tournament share one.

## Space and shape
- Screen edge 18. Rows at least 62 tall, tap targets at least 44.
- Corners: 6 answer marks, 10 small controls, 12 fields, buttons and photos, 18 sheets, filters and large photos.
- Rows are split by a 1px line. A filled box is for something you tap or type in, or a game in the bracket.

## Drawing
Numbered jerseys, the court and the bracket. The crow and cat face off behind the count on the List tab.
The owner asked to keep them, so they stay. No other animals or mascots.

## Behaviour
- Rows stay put while people are being marked. They sort again on leaving the tab.
- Undo instead of "Are you sure?". Anything that takes a lot with it keeps its Undo until the next change.
- Leaving a form early keeps what was typed. "Done" never throws anything away; "Cancel" is for forms with their own save button.
- Everything that can be dragged can also be tapped.
- The app follows the iPhone's text size, up to 1.3 times.

## Words
- Helper text only for a format, a limit or a consequence.
- "Team 1" once a tournament is over, the setter's name before that.
