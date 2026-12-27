# steg

A thoughtfully designed goal tracking system that supports daily, weekly,
monthly, and annual goals. Focused on clean design and meaningful interactions.

## What is steg?

steg (/steːɡ/) is a goal tracking app built for people who appreciate clean
design and thoughtful interactions. It strips away the complexity found in most
habit trackers to focus on what matters: your progress.

This isn't just another cluttered productivity app. It's a carefully crafted
tool that includes:

### Goal Types & Tracking

- **Countable Goals**: Track numerical targets with animated progress indicators
- **Yes/No Goals**: Simple completion tracking with daily streaks
- Support for daily habits, weekly targets, monthly milestones, and annual
  objectives

### Smart Reminders

- Context-aware notifications that know when you need them:
  - Daily goals check for today's completion
  - Weekly goals remind you on Thursday if behind
  - Monthly goals alert on the 25th if off track
  - Annual goals compare to expected pace on the 1st of each month

### Journal

- Write about your day in plain words, and the goals you mention update
  themselves
- Every update shows the words it came from and can be undone with one tap
- When Claude isn't sure something counts, it asks instead of adding it
- An entry is only sent to Claude if you choose to update goals

## Philosophy

While most tracking apps overwhelm you with features, steg embraces minimalism
in both design and function. Every element serves a purpose, from the circular
progress indicators to the mathematically spaced grid layouts.

The goal isn't to gamify your habits - it's to provide a calm, focused space for
tracking what matters to you. Simple to use, but thoughtfully crafted.

## Getting Started

You need [Wasp](https://wasp-lang.dev) 0.15 and Docker. Copy the example
settings, which work as they are for local use:

```bash
cp .env.server.example .env.server
```

Start the database and leave it running:

```bash
wasp db start
```

In a second terminal, create the tables and start the app:

```bash
wasp db migrate-dev
wasp start
```

Run the calendar tests with `npm test`.

The journal needs an `ANTHROPIC_API_KEY` in `.env.server` to update goals.
Without one it only saves entries. Each entry sent to Claude costs one or two
cents, and one account can send 40 a day.

Reminder emails need real Mailgun values in `.env.server`, and a server that is
always running.

Visit [getsteg.app](https://getsteg.app) to start tracking your goals.

## Contributing

We welcome contributions! Whether it's:

- 🎯 New goal tracking features
- 🎨 Design improvements
- 📝 Documentation updates
- 💡 Usability suggestions

Feel free to open an issue or submit a pull request.

## Learn More

- [Privacy Policy](https://steg.app/privacy)
- [Terms of Service](https://steg.app/terms)
- [Support](https://steg.app/support)

## Credits

The stegosaurus is an engraving from O. C. Marsh's _The Dinosaurs of North
America_ (1896), which is out of copyright.

## License

MIT License - feel free to use this in your own projects!
