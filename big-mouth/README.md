# Big Mouth

Five browser games played with your voice, over your own live camera picture.

- **Ort! Ort!:** a side-view platformer in five levels. The seal heads right by itself; bark “ort!” to jump on land and swim up in water. Louder is higher, and other sounds do nothing.
- **Do Re Mi:** an isometric wall slides in. Its hole sits as high as the note, so sing that note to float the ball through.
- **Ping Pong:** two players on an isometric table, each with their own half of the picture on a paddle. One shouts “one!” to hit and Two shouts “two!”. Timing aims the ball, loudness sets its speed, and a badly timed smash flies long. First to 7. Without a microphone, tap your half of the screen or press 1 and 2.
- **Sprint:** two players race 100 metres, best of three. One chants “one one one” and Two chants “two two two”, both at once; every word drives that runner forward. The camera pulls back as the gap grows.
- **Copycat:** sing back a tune that grows by one note each round, in any octave.

`levels.js` holds the seal levels, and the tests prove each one can be finished. `engine.js` holds the voice measurement and rules (no DOM); `game.js` holds the camera, sound, drawing and controls.
Setup measures the room, an ordinary spoken word the player's own “ort” and low Do, so quiet voices, children and noisy rooms all work.

“One” and “two” are heard by `listener.js`, a small neural network (two GRU layers, 65,000 numbers, in `listener-data.js`) that runs on the device and can tell both words apart when two people talk at once. It was trained on thousands of real voices from Speech Commands v0.02 by Pete Warden, Google ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), mixed into overlapping chants with echo and noise. The scripts are in `scripts/listener/`: unpack the collection into `data/`, then run `prep.py`, `train.py 1500 model.pkl` and `export.py model.pkl listener-data.js`. `evalset.py` and `score.mjs` compare it with an older `engine.js` on people it never trained on.

“Ort” is not in that collection, so it is still matched to how the player barked it at the start, sound by sound and in order (`Ears` in `engine.js`). `record.html` is a page for collecting real recordings of it: 60 words in one WAV file, 1.6 seconds each, in the order of `PLAN` in `record.js`. Nothing is uploaded.

 `tests/big-mouth-words.json` holds outlines of computer-spoken words, so the tests can check that the commands work and other words do not.
Camera and microphone are used on the device only: nothing is recorded or sent. One photo of the best moment is kept in the page until it closes or the player saves it.
Without a microphone, drag up and down or use the arrow keys and Space.

Fonts: Bowlby One and Outfit, SIL Open Font License (see `fonts/`).
