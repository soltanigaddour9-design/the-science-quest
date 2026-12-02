# Testing report

Date: 2 December 2026. Environment: headless Google Chrome on Linux, a local PeerJS signalling server, real WebRTC data channels between separate browser profiles (each profile behaves like a separate device).

## A. Executed automated tests

### 1. Engine unit tests (`npm test`, 32 tests, all passing)

| Area | What was checked |
|---|---|
| Question bank | 75 main + 30 reserve; category split 15/15/15/10/10/10; pools 35/24/16; 15 riddles; every stored answer accepted by the auto-marker; a wrong answer rejected; public payloads never contain answers or explanations |
| Full competition | Seven simulated teams from lobby to awards: 35 + 24 + 16 questions, no repeated question, each team 5 questions in Round 1 and 6 in Round 2, 24 distinct boxes, scores equal the sum of awarded points, fixed points only |
| Qualification | Five different random seeds: every qualifier scored at least as much as every eliminated team |
| Wheel | Controlled randomness uses every Round 1 question exactly once, never lands on an empty category, gives each team variety, and the final angle puts the chosen segment under the pointer |
| Answer rules | Duplicate submission returns the original receipt; answers cannot change; only the active team can answer; wrong question ids and late answers rejected; 1.5 s grace window accepted; early close when all teams locked |
| Double Points | Before the question only, once per round, doubles a correct answer, can be switched off before START and is locked afterwards |
| Pause | Countdown, clues and progression frozen for 10 simulated minutes; no answers while paused; resumes at the same remaining time |
| Riddles | Clues unlock progressively and identically for all teams; a pause freezes clue unlocking |
| Emergency | Awarded points removed, Double Points restored, same-category reserve replacement, new GET READY window |
| Sudden death | No tie; 3-way tie for 2 places; 4-way tie for 1 place; tied final; nobody correct; everyone correct; reserve exhaustion handled by an organizer decision |
| Recovery | Host down for 2 minutes mid-question: restored paused with the same remaining time, then completed normally |
| Security | No answer, explanation, question id or hidden box content in any team or board view before the reveal; team codes only in the teacher view; teams cannot use teacher actions; END needs confirmation |
| Timing | Full timers, nobody answering, every timer running out: automatic opening 2.9 min, Round 1 59.5 min, Round 2 60.0 min, break 10 min, Round 3 26.1 min |

### 2. Two-phone demo, end to end (`tests/e2e/demo_flow.py`, run twice)

Phone 1 hosted (teacher + server + live board preview), Phone 2 played Grade 10A, a third profile showed the full smartboard display; six teams simulated; Quick tour, about 16 minutes.

Executed and passed in the final run:
- Opening ceremony, Round 1, Round 2, break, Round 3 and awards, in order, automatically.
- Teacher SPIN for the human team; automatic spin for simulated teams.
- Student Double Points, box selection, and every answer format submitted from the phone (multiple choice, true or false with justification, numeric keypad, matching, fill in the blank).
- Emergency question triggered by the teacher during a live question: replaced, banner shown on the board.
- PAUSE: remaining time identical after 3 seconds (19 836 ms both times), overlays on every device, RESUME continued.
- Student phone closed and reopened: rejoined automatically as the same team with saved credentials.
- Host phone page reloaded during the Final Battle: game restored, paused at the same point, resumed from the dashboard.
- Sudden death resolved a tie in Round 2 (first run) and a 50–50 tie in the Final Battle (second run).
- Certificates (7) and the performance report opened from the dashboard.
- Final run: **0 page errors**. One transport warning ("message too big") was found and fixed by switching to chunked binary messages (verified in test 3).

### 3. Smartboard as server (`tests/e2e/board_host.py`)

Smartboard hosted; teacher phone and team phone connected remotely. Passed: wrong teacher PIN blocked, wrong team code rejected, teacher spun the wheel remotely, team answered and received a receipt, END COMPETITION with typed confirmation, final report delivered to the teacher phone and 7 certificates rendered, 0 errors.

### 4. Layout check of every question (`tests/e2e/gallery.py`)

All 105 questions rendered on the 1920 × 1080 smartboard in question and reveal states (210 screens) through the Question Bank Preview. Overflowing layouts were found and fixed (figure questions, riddles, matching reveals).

### 5. Answer key

`bank-tool.html` unlocked the encrypted bank, re-validated all 105 answers and produced the printable answer key.

## B. Not yet tested (please rehearse)

| Test | Why it matters |
|---|---|
| Real phones (iPhone Safari, Android Chrome) on the school Wi-Fi | School firewalls sometimes block WebRTC. The two-phone demo on the real network is the decisive check |
| The real smartboard browser at full screen | Animation smoothness and sound depend on its graphics hardware and browser |
| Seven real team phones at once | Tested with simulated teams only; the load is small (a few kilobytes per update) |
| Sound volume in the amphitheater | Sounds are generated live; adjust the smartboard volume during the rehearsal |
| A full 190-minute run with real timers | Timing was measured in simulation, not with a live audience |

## C. Known limitations

- The free PeerJS service must be reachable. If it is down or blocked, devices cannot find each other (see `docs/DEPLOY.md`, Network notes).
- The host device must stay awake with the page open. The smartboard is ideal; in demo mode Phone 1 keeps its screen on automatically where the browser allows it.
- Saved progress lives in the host browser. Clearing that browser's data or switching browsers loses the saved game (use "Download backup").
- Phones cannot vibrate on iPhone (browser limitation) and sounds play only after the first tap on each device.
