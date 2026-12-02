# THE SCIENCE QUEST

**AL KIFAH INTERNATIONAL SCHOOLS · SCIENCE TEAM**
Designed & Organized by Dr. Mondher Tarchi

A cinematic, real-time multiplayer science competition for Grades 9 to 12: seven teams, three rounds, 105 scientific challenges, 190 minutes. One smartboard, one teacher phone, one phone per team.

Live site (after GitHub Pages is switched on): `https://soltanigaddour9-design.github.io/the-science-quest/`

## The pages

| Page | Who uses it | What it does |
|---|---|---|
| `index.html` | Everyone | Cinematic home page, round guide, Warm-up Lab practice game, portals |
| `board.html` | Smartboard | Hosts the competition (it is the game server) and shows every scene |
| `teacher.html` | Teacher phone | START, SPIN THE WHEEL, PAUSE/RESUME, EMERGENCY QUESTION, SOUND, END. Also runs the two-phone demo |
| `play.html` | One phone per team | Join by QR, ready check, Double Points, box choice, answer and lock |
| `certificates.html` | Teacher | Printable certificates, performance report, CSV export, team access cards |
| `bank-tool.html` | Organizer only | Unlock and print the answer key, change the passphrase, publish edited questions |

## Competition day

1. On the smartboard, open `board.html`, type the teacher passphrase, choose **Competition**, press **Create competition**.
2. Scan the teacher QR with your phone. This opens the dashboard with the private PIN.
3. Give each team its private 4-digit code (Teacher dashboard → Team access codes, or print the team cards).
4. Teams scan the big QR on the smartboard, pick their grade and enter their code.
5. Press **START COMPETITION**. Everything else runs automatically. In Round 1 you press **SPIN THE WHEEL** for each team.

If the smartboard browser is closed or refreshed, open `board.html` again and press **Resume**. The game comes back paused at the exact second it stopped; press **RESUME** on your phone. Phones reconnect by themselves.

## Two-phone demo

1. Phone 1: open `teacher.html`, type the passphrase, choose **Quick tour** (about 15 minutes, all three rounds) and press **Start demo on this phone**. Phone 1 is now the server, the teacher dashboard and a live smartboard preview.
2. Phone 2: scan the "Second phone" QR shown on Phone 1. It plays Grade 10A (or the team you chose). The six other teams are simulated.
3. Keep Phone 1's screen on and the page open. Turning the phone sideways enlarges the preview.

## How it works

- **Server-authoritative:** the host browser (smartboard, or Phone 1 in demo) runs `js/engine/engine.js`. It owns every timer, answer, score, qualification and tiebreaker. Phones only send intents ("ready", "lock answer B").
- **Real-time:** devices connect peer-to-peer over WebRTC using PeerJS. The free PeerJS cloud service introduces the devices; game data then flows directly between them.
- **No answer leaks:** the question bank is AES-256 encrypted in `data/bank.enc.json`. Only the host decrypts it. Phones receive a question only when it starts, riddle clues only as they unlock, and the correct answer only at the reveal.
- **Fairness:** fixed points, no speed bonus, no negative marking, a 1.5-second grace window after zero for slow networks, the first locked answer counts, scores reset every round.
- **Recovery:** state is saved to the host browser on every change, with five rotating backups and a manual "Download backup".

Why this design: it needs no paid server and nothing to install, and it runs entirely from GitHub Pages, which you can manage from a phone.

## Timing budget (full mode)

| Part | Planned | Measured worst case (every answer timer runs to zero) |
|---|---|---|
| Opening ceremony | 10 min | 2.9 min automatic sequence, plus your welcome and the readiness check |
| Round 1 · Science Wheel | 60 min | 59.5 min (35 turns of about 100 s, 60 s answer time each) |
| Round 2 · Mystery Box | 60 min | 60.0 min (24 turns, 90 s answer time, 25 s box choice) |
| Break | 10 min | 10.0 min |
| Round 3 · Final Battle | 40 min | 26.1 min, leaving about 14 min for sudden death or applause |
| Awards | 10 min | Champion reveal, then certificates at your pace |

No answer time was shortened. When every answering team has locked in, the question closes 2 seconds later, so real rounds usually finish early. Each sudden-death question adds about 1.5 minutes.

## Double Points

Each team may use Double Points once in Round 1 and once in Round 2, always before the question appears. It can be switched off in the teacher dashboard before START.

| | Without | With Double Points |
|---|---|---|
| Round 1 maximum per team | 50 | 60 |
| Round 2 maximum per team | 120 | 140 |
| Final Battle maximum | 230 | 230 (not available) |

## Questions

- 75 main questions: Biology 15, Chemistry 15, Physics 15, Earth and Space 10, Environment 10, General Science 10.
- 30 reserve questions (5 per category) for emergency replacements and sudden death.
- 15 riddles (WHO AM I? / WHAT AM I?) with progressively revealed clues.
- Formats: multiple choice, calculations, graph interpretation, visual identification, Science Detective, Find the Mistake, Predict the Result, matching, fill in the blank, true or false with justification.
- The plaintext bank is **not** in this public repository. Use `bank-tool.html` with the passphrase to view or print it.

## Tests

```
npm install
SQ_PASS="your passphrase" npm test     # 32 engine tests, including a full simulated competition
```

See `docs/TESTING-REPORT.md` for what was executed and what still needs a real rehearsal.
