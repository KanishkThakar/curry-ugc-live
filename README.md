# Curry UGC Live

A public board of the creator program, showing followers, posts, reels, views, likes and comments. It runs without Vercel and without your computer:
- **Every 6 hours:** GitHub Actions (`.github/workflows/update.yml`) fetches Instagram through Apify and YouTube through its public feed, then saves `state.json`.
- **About every 30 minutes:** the Mac helper runs `node scripts/update.mjs --counts` and pushes follower and post counts while the Mac is awake.
- **Adding or editing a creator:** edit `creators.json`, using the Instagram handle without the @.
- **What it holds:** public stats only. No phone numbers, payments or notes.
