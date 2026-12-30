# steg, private journal

A journal that answers questions about itself. Entries, search and answers all
stay on your computer: the internet is used once, to download the models.

You need [Node](https://nodejs.org) 22.13 or newer, 16 GB of memory and 5 GB of
disk space.

```bash
npm install
```

```bash
npm run setup
```

```bash
npm start
```

Then open <http://localhost:4117>. "add old notes" takes text files, Markdown
files (one per day, or one long file with a dated heading for each day) and Day
One exports.

Everything is kept in `~/.steg`. Copy `journal.db` from there to back it up, or
delete the folder to remove everything. Set `STEG_HOME` to keep it somewhere
else.

## How an answer is made

1. Each entry is cut into pieces of up to 1,100 characters. A question is
   matched to them by words and by meaning, and a second model ranks the
   best 60.
2. The top pieces, about a page of text, go to a 4-billion-parameter model that
   notes the facts that matter and then answers.
   Counts and totals get a second look: it goes through its own notes again
   before the answer stands.
3. The quotes under an answer are copied from your entries by code, never
   written by the model.
