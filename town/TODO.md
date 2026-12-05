# To do

Ideas and gaps noted while building, newest first. Cross them off (or delete them) as they ship.

## Housekeeping
- [ ] Mark the three built suggestions handled in-game: `admin suggestions done 1`, `done 2`, `done 3` (wood rework, 3D shower, bank teller).

## Gaps
- [ ] **Work lines for the other producers.** Farms, workshops, breweries and the contractor's yard still use the generic "serving customers" shift lines (`JOBS.work`). Give each its own in `D.WORK_LINES` (feeding chickens, turning chair legs on the lathe, stirring the mash, framing walls) and a matching 3D pose in `animate()` instead of busy hands, the way logging camps chop and sawmills saw.
- [ ] **The sawmill in 3D.** It's still the generic machine room. Give it a log deck, a bandsaw and carriage, a green chain and stacks of boards in the yard, like the logging camp's landing.
- [ ] **Check on screen:** the sawing pose, and the 3D buy and deposit buttons at camps and mills, passed the logic tests but haven't been watched in the browser.

- [ ] **Custom interiors for every place** (`SCENES` in index.html). Done: Sal's. Next: Rosie's Diner, Finch's, the bank, Town Hall, the motel, Willow Creek, then player buildings by type (homes, cafés, bars, shops, farms, workshops, the sawmill, the cannery).

## Set aside for later
- [ ] **Touch controls for 3D on phones:** an on-screen joystick or tap-to-walk, so you can walk around without a keyboard. (Dragging to look, tapping things and the Actions menu already work.)
- [ ] **Say "boards" instead of "lumber"** everywhere players see it, keeping `lumber` as the internal item name so saves don't change.
- [ ] **The whole game playable from 3D.** Cover the commands that still need typing in the 3D view, toward the goal of never needing the text box.
