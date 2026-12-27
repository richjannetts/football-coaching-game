# Match 1 storyboard

Agreed with Rich on 27th November 2026. The visual version is a published page for Rich; this is the plain list the code follows. Rules marked "to check" wait for Rich's club rule set.

| Level | Moment | Score after | Status |
| --- | --- | --- | --- |
| 1 | Our centre kick | 1-0 | Built |
| 2 | Their centre kick | 1-0 | Built |
| 3 | Our goal kick (spread wide, find a friend) | 1-0 | Built |
| 4 | Their goal kick (back, wait, GO) | 1-0 | Built |
| 5 | Our kick-in (FA pass-in or dribble-in) | 1-0 | Built |
| 6 | Their kick-in. They score a great shot before half-time, told not tested | 1-1 | Built |
| - | Half-time: drinks and a team talk, told at the start of level 7 | 1-1 | Built |
| 7 | Second-half centre kick (who kicks off is told, never tested) | 1-1 | Built |
| 8 | Our corner (FA 5v5: five yards). Hits the post | 1-1 | Built |
| 9 | Their corner (FA 5v5: five yards). Our keeper catches it, dribbles out and passes up to start a break, and our front player is tripped: a penalty | 1-1 | Built |
| 10 | Our penalty in the last minute (spot 7 yards out, from FA guidance for officials). She picks a corner and scores | 2-1 | Built |
| - | Full time: handshakes and Coach praises the effort, told at the end of level 10. Match shiny | 2-1 | Built |

## The cup (27th December 2026)

The levels are played as a cup of four matches. Every match starts with our centre kick, brings back restarts she knows and adds one new kind. Help fades for each restart as she meets it in new matches. See "The cup, repeats and help" in CLAUDE.md. The rounds are kept in `src/data/levels.json`:

| Match | New | First half | Second half | Score |
| --- | --- | --- | --- | --- |
| Round 1 | Centre kicks and goal kicks | 1, 2, 3 | 7, 4 | 1-0 |
| Quarter-final | Kick-ins | 1, 3, 6 | 7, 4, 5 (we score) | 2-1 |
| Semi-final | Corners | 1 (saved), 4, 5 | 7, 8 (we score), 9 (we score on the break) | 2-0 |
| Final | The penalty | 1, 3, 6 | 7, 8, 9, 10 | 2-1 |

In the final, if a mistake gives them an extra goal, our corner at level 8 goes in off the post, so it ends 3-2 to us. The tests check every match's story.
