# Big Mouth

Three browser games played with your voice, over your own live camera picture.

- **Splash:** loudness raises the wave under the duck. Clear the rocks, hush under the clouds.
- **Do Re Mi:** pitch floats the ball. Sing the note shown to pass through the hole.
- **Copycat:** sing back a tune that grows by one note each round, in any octave.

`engine.js` holds the voice measurement and rules (no DOM); `game.js` holds the camera, sound, drawing and controls.
Setup measures the room, an ordinary spoken word and the player's own low Do, so quiet voices, children and noisy rooms all work.
Camera and microphone are used on the device only: nothing is recorded or sent. One photo of the best moment is kept in the page until it closes or the player saves it.
Without a microphone, drag up and down or use the arrow keys and Space.

Fonts: Bowlby One and Outfit, SIL Open Font License (see `fonts/`).
