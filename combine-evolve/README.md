# Combine & Evolve

Start with Water, Fire, Air and Earth. Drop one word on another to make something new. There are 1,320 things to find. Pairs with no good answer bounce apart. Anything alive moves into a small 3D world with its own climate.

It runs offline with no accounts, no AI and no dependencies. Progress is saved in the browser (`combine-evolve-v2`). Real discoveries from the first version (`combine-evolve-v1`) are carried over, and that old save is left alone.

## The recipe book

The recipes are plain text in `book/`:

    🐧 Penguin = Bird+Ice | Bird+Snow

- A `[type form]` line sets the chapter and, for living things, the 3D body.
- `+0` after a pair marks a weaker idea that gives way if another line wants the same pair.
- `0-picks.txt` settles pairs that two good ideas both claim. Otherwise the first line wins.

After an edit, run `node combine-evolve/build-book.mjs --check`. It writes `recipes.js` and lists unknown words, clashes and anything that can't be reached. `npm test` fails if `recipes.js` is out of date.

Fonts: Bagel Fat One and Gabarito, both under the SIL Open Font License (see `fonts/`).

## Saves

Words are kept in `localStorage` after every find. Open copies of the game merge instead of overwriting each other; `era` goes up on "Start over" so that a reset is not undone. A save that cannot be read is put aside under `combine-evolve-v2-unreadable`. "Keep your words" in the Book makes a link that holds the whole collection after the `#`, so it is never sent to a server: three bytes a word, hashed from the word's id (`toCode`, `fromCode`). Renaming a word breaks its mark in old links.

## Cards and looks

The Book is a binder of cards (`cards.js`, `cards.css`). Steps, Recipes, Used in and the rank are all worked out from the recipe book, so new recipes can change them. A look is one block of variables in `cards.css` plus a line in `looks`; Candy is the original. Each look's fonts are bundled in `fonts/` with their Open Font Licences.
