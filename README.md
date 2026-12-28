# Book Constellation

Alice's books as a galaxy: each book is a star, and lines join books that share themes. Live at [aliceinstories.com](https://aliceinstories.com).

The live site is read-only and shows the committed `public/alice-library.json`. Running the app locally opens edit mode, where books can be added and connections computed.

## Running it

```bash
npm ci
npm run dev    # http://localhost:3000
npm test
```

Edit mode needs a `.env.local`:

- `ANTHROPIC_API_KEY`: finds the connections between books when you sync
- `NEXT_PUBLIC_ANALYSIS_MODE=claude` (optional): uses Claude for connections after other imports too, instead of the local text comparison
- `GOOGLE_BOOKS_API_KEY`: looks up covers, subjects and descriptions
- `CLAUDE_MODEL` (optional): the Claude model that finds connections, `claude-sonnet-4-6` by default

`NEXT_PUBLIC_READ_ONLY=true` turns on the read-only mode the live site uses. `SITE_URL` (optional) is the address used in link previews and the sitemap, `https://aliceinstories.com` by default; set it to `http://localhost:3000` to check previews locally.

## Book pages

Every read book has a page at `/book/<slug>`, which opens the galaxy on that book, and its own link preview card. The pages, cards and `sitemap.xml` are built from `public/alice-library.json`, so they update when that file is pushed. The build downloads each cover from Google Books; a card whose cover fails to load shows a star instead.

Slugs come from the title without its subtitle. If two books share one, the book read first keeps it and the other adds its author's last name.

## Updating the books

The book list comes from Goodreads by way of [alicehli.com](https://www.alicehli.com), which publishes it as `data/library.json`.

1. Export your library from Goodreads (My Books → Import and export).
2. In `personal-website`, run `build-books.mjs` on the export, then commit and push.
3. Here, run `npm run dev`, open http://localhost:3000 and press **Sync from alicehli.com**. `New books only` keeps the current connections and adds some for newly read books and read books that have none; `Rebuild all` replaces every connection.
4. Open the graph and press **Export JSON**.
5. Move the download to `public/alice-library.json`, commit and push.

## Posting to r/dataisbeautiful

1. Post on a Monday, US Eastern. The subreddit allows personal data only then.
2. Open [aliceinstories.com/?poster](https://aliceinstories.com/?poster), which swaps the controls for a title, a caption and a key. In the browser's device toolbar set the size to 1080x1350 and the device pixel ratio to 2, wait 10 seconds, then capture a screenshot.
3. Start the title with `[OC]`.
4. Post the first comment right away. Posts whose first comment does not name the data source and the tools get removed.

```text
Data: my Goodreads export (every book I've marked as read, with my ratings and reviews), plus genres from the Google Books API.

Tools: Next.js and react-force-graph for the drawing, and Claude Sonnet 4.6 to find the links.

How to read it: each star is a book I've read. A line joins two books that share themes. Colour is genre, shape is my rating, and a soft glow means I wrote a review. The coloured stars around the edge with no lines are books that share no strong theme with another. The faint dots in the background are books I want to read.

Interactive version: https://aliceinstories.com
```

A recording of **Play the timeline** can go in the comments.
