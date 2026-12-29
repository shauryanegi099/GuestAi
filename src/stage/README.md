# The 3D hotel

One canvas behind the whole website, one building on it. `types.ts` is the contract. Nothing outside this folder touches three.js, and nothing in here knows React.

## Use it

```ts
import { Stage, StageUnavailable } from '@/stage/stage'

const stage = new Stage({ canvas, background: '#E3DEE1', still: reducedMotion }) // throws StageUnavailable: show the plain list of rooms instead
stage.resize(innerWidth, innerHeight) //      again whenever the window changes
stage.setRect({ x, y, width, height }) //     where the building sits, in CSS pixels of the canvas; the first call is instant
stage.load(building, rooms) //                called again, the old building turns into the new one
stage.setRooms({ r101: 'occupied' }) //       as often as you like; rooms that are not named keep their state
void stage.begin({ kind: 'building' }) //     the opening, once, instead of the first setShot
void stage.setShot({ kind: 'floor', floor: 2 }) // resolves when it has arrived or was replaced
const unbind = stage.bind(layer, { turn: true, zoom: true }) // a transparent element over the canvas
stage.on('pick', ({ room, floor }) => {}) //  the room and its floor. Beside the rooms of a closed building only the floor, on open ground nothing
stage.at(x, y) //                              the same for a point nobody has pressed, for example while a guest is carried
stage.label('pool') //                         where the name of a part of the building belongs
stage.on('move', () => stage.where('r101')) // for labels that are pinned to a room
stage.destroy()
```

Scroll story: `stage.setPose(mixPose(stage.poseOf(a), stage.poseOf(b), t))`. Ask `poseOf` again when the rect changes. Floors, roofs and the board follow the pose too, and where the story ends there is exactly the picture that `setShot` makes. `setShot` takes the camera back without a jump.
Extra options: `font` (of the numbers, default Geologica) and `trees`.

What it does with awkward orders:

- `load` throws a plain sentence when a building makes no sense, before it touches anything: the building before stays. Rooms whose ids were there before keep their states. A floor or a whole hotel without rooms is fine.
- A room nobody has said anything about is empty and white. A word that is no state changes nothing and gives one line on the console.
- A rect without size is ignored until the element has a real place. A shot of a room that is not there, or of a board without rooms, shows the building.
- The shot `front` is for a wide low strip: the row with the most windows, near and from the front. The rest of the building goes on beyond the edges. A hotel without rooms shows the building.
- `picture` refuses impossible sizes. What is on the screen does not notice a photograph.

## How it is built

- `plan.ts` turns a building into boxes, roofs, rooms and the board. Only numbers, no three.js. `shots.ts` finds the camera for every shot, building and shape of the rect.
- A wing with more rooms than fit into it is shown longer (`roomy` in `core/building.ts`), so that no room gets too narrow for its number. The hotel keeps the building it was given; only the picture grows.
- `spring.ts`: everything that moves is a spring without bounce, so it can be sent elsewhere at any moment.
- `light.ts`: daylight is not guessed on the picture, every surface remembers it. Each round looks from four points of the sun and six of the sky and mixes that into one light map (`uLight`). While something moves the map follows within a few frames; when all is still, 40 rounds make it perfectly soft. Turning the camera costs no light at all. When a single room changes, only the light around it starts again, and not from nothing (`stir(KEEP, near)`): the rest of the picture must not shimmer.
- Light is measured against open ground: ground in full daylight is exactly 1, so it has exactly the colour of the page. That is why the canvas has no visible edge.
- `model.ts` building, roofs, ground, trees. The trees stand in loose groups behind the building, always the same ones for the same building, and one that would be cut by the edge of the picture is left out. The ground shows a breath of the walls right at their feet (`breath`), and stays bright under parts that are not solid yet (`under`). `rooms.ts` glass and what is in it. `numbers.ts` letters as distances, sharp at every size. `arc.ts` the thread of a move, drawn on top of the finished picture and dissolving towards a room that is hidden.
- `board.ts`: rooms are dealt like cards. The building goes first, then each room folds flat, glides out in front of the building, comes down on its place and stands up again. The board lies in front of the building (`frontOf`), so that rooms that still stand are never in the way. A thread dissolves meanwhile and draws itself anew when the rooms have landed; a carry waits.
- `boardOf` in `plan.ts` makes the rooms as large as possible. Where their digits would be lower than 11 pixels, the digits decide instead: a hotel of 300 rooms still has digits of 10 pixels at 900 x 700 and of 7 on a phone. Digits under 5 pixels fade out (about 600 rooms on a phone): show such a hotel floor by floor.
- `begin`: starts low in front of a hotel with empty rooms and rises to the shot while they fill from left to right. On its way the camera goes just so much farther away (`swing`) that the edge of the picture never cuts the hotel. A press, a key, another shot or `setPose` ends it at once, and the press that ends it picks nothing.
- `picture.ts`: draws at the size of the rect only, 4 samples per pixel, soft border. While the camera rests every picture is shifted a little and joins a memory of the last ones, so no edge trembles. Rooms that change are marked (`marks`), and there the memory lets go.
- `stage.ts`, `tick`: things travel → draw; only colours and light change → draw with the memory; nothing changes → perfect light → an exact average of 16 pictures melts in → no more frames. `wake()` starts it again, `cut()` empties the memory after a jump.
- `quality.ts` makes moving pictures smaller when frames come late. The still picture is always full size.
- `pick.ts` works out what is under the pointer from the same numbers, without the graphics card.

## Be careful

- The page behind the rect must have exactly the colour given as `background`. No gradients there.
- Amber, green, blue and dark grey mean room states and nothing else. Everything else is white, soft grey or champagne. A chosen room is lifted and gets a white line, one under the pointer is lifted a little; neither changes its colour. `highlight` turns the others white, and in the building and on a floor they also go down, so that nobody hides the ones that are meant.
- In the room shot only the chosen room keeps its colour, and the one under the pointer gets it back. It needs no white line there. The number of a neighbour is only shown when it can be read completely.
- After `carry` tell `setRooms` what is true now. Until then the old room counts as in service and the new one as occupied. What `setRooms` says during a carry is what is shown in the end.
- `still` is fixed for the life of a stage. When the visitor changes the setting, destroy it and make a new one.
- One canvas, one stage. After `destroy()` the same canvas can be used again if it is still in the page. One that was taken out gives its graphics memory back for good.
- Keep everything in the one scene (`world`): three.js copies the picture out after every render call, and that is expensive.
- What fades goes into the `fades` groups, which are drawn after all solid things. It draws its depth first, so something that is almost gone could still hide what appears behind it: cut the end off with `rest()`. What lies on a fading floor has to be drawn after it (`here`).
- A new kind of surface needs three programs: seen, casting shadow, taking light. Copy how the roofs in `model.ts` do it. Its place in the light map must be a `centroid` varying, or pixels on its edge show the light of its neighbour in the map.
- The ground, the trees and the light map belong to one hotel. Whatever is kept from the hotel before has to be put right when that has gone, so that a changed hotel looks exactly like a new page (`grounded` in `model.ts`).
- `cast` is a reserved word in GLSL.

## Try it

- `npx vite --config lab/vite.config.ts` opens the bench at http://localhost:5310 with a button for everything. In the address: `?shot=room&room=213&building=tower&hour=18&size=800x500&still&bare`. `?shot=arrival` plays the opening.
- `node lab/check.mjs` tries it in Chrome, about ten minutes, or only some parts: `node lab/check.mjs shots picking`. Run it after every change here. `lab/checks/picture.mjs` is about what one sees, `moves.mjs` about what moves, `page.mjs` about what a page and its people do with it, `speed.mjs` about milliseconds.
- A check that has never failed proves nothing. When you add one, put the fault into the engine on purpose and see that it is noticed.
- `test/stage.test.ts` checks framing, board and springs without a browser. `node lab/snap.mjs out.png "?shot=board" 1440 900 2` takes a picture.
