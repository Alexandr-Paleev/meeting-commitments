# Project notes

Meeting commitments: upload a short English recording of two people planning work and get the
final agreed tasks with owner and deadline, the proposals that did not become commitments, the
questions still open and the items that need clarification. Every value carries a verbatim quote
with speaker, timestamp and a play button for just that sentence.

- Demo: https://meeting-commitments.vercel.app
- Video walkthrough: https://drive.google.com/file/d/18gyT4uOohGfo7Fn9Y0whzTvmwQu5X-J4/view
- Setup and how to run everything: `README.md`

## How it works

1. The browser checks size (4 MB) and duration (3 minutes), then uploads the audio to
   `/api/transcribe`. Deepgram Nova-3 transcribes it with speaker labels, and the server splits the
   words into sentence segments. Each segment takes the speaker of most of its words, with the
   lowest speaker confidence among them; below 0.7 the page shows "Speaker unclear" instead of a
   name. Silence, a count other than two speakers and audio over 3 minutes are declined here. The
   transcript appears on the page right away.
2. The browser sends that transcript, signed by the server, to `/api/extract`. Gemini returns
   structured JSON in which every value cites segment ids, never quoted text. Code turns the ids
   into quotes, speakers and times, so a quote cannot be invented.
3. `lib/verify.ts` checks the answer without a model: each speaker introduces themselves by that
   name or the other one addresses them by it, in a segment whose speaker is sure; an owner is
   supported by a quote naming them, or spoken by them with a sure speaker; a deadline appears word for word in its quote; relative wording is flagged unless the
   recording states the date; a year is never added unless said. Problems go back to the model
   once. Anything still failing moves to Needs clarification, so an unsupported item is never
   shown as agreed, and unconfirmed speaker names turn into a decline.

## Expected vs actual

Six recordings voiced from scripts (`samples/scripts/`), run through the same functions the app
uses: 3 times each in the first evals, 5 times each in the current one. The expected results were
fixed before any run: Claude drafted them from the scripts at my request, I reviewed and committed
them, and they were never changed. The eval (`npm run eval`) checks sections, owners, deadlines,
flags, earlier values and kinds, the time of every quote against the true line times, and the name
shown with every quote and every transcript line.

| Sample | What it tests | Expected | First eval | Word labels not yet used | Current |
|---|---|---|---|---|---|
| A | Every required case | Release notes (Daniel, by Tuesday, earlier by Wednesday); pricing page (no owner, before Friday); launch email (Emma, by Thursday); banners cancelled; webinar deferred; legal terms an open question | 3 of 3 | 2 of 3 | 5 of 5 |
| B | A with one agreement changed | As A, but the banners stay agreed (Emma, this week) | 0 of 3 | 1 of 3 | 5 of 5 |
| B vs A | Only the changed agreement differs | Only the banners differ | 2 of 3 pairs | 3 of 3 pairs | 5 of 5 pairs |
| C | An agreement that stays ambiguous; a deadline resolved from a date said in the recording | Agenda (Laura, by Friday = March 7); training room (Kevin, no deadline); live demo needs clarification (who runs it: Kevin or Sam); lunch rejected; two open questions | 0 of 3 | 3 of 3 | 3 of 5 |
| D | Speakers never say their names | Decline | 3 of 3 | 3 of 3 | 5 of 5 |
| E | Ten seconds of silence | Decline | 3 of 3 | 3 of 3 | 5 of 5 |
| F | Five minutes, over the limit | Decline | 3 of 3 | 3 of 3 | 5 of 5 |
| All | | | 12 of 18 runs | 15 of 18 runs | 28 of 30 runs |

Reports: `eval/baseline/report.md` (first eval), `eval/utterance-speakers/report.md` (before
speakers were taken from word labels), `eval/report.md` (current), and two more explained under
What failed. The middle column comes from the old checks; `eval/utterance-speakers/report.md` now
shows the same outputs under the current, stricter checks: 9 of 18, because every transcript of A,
B and C showed some lines under the wrong name. In the app, F is refused in the browser before
upload; the eval checks the server's own refusal.

In the current eval no quote and no transcript line showed a wrong name. The price of that: 84 of
413 quotes on the result pages and 205 of 940 transcript lines showed "Speaker unclear" instead of
a name.

## What failed

- Speaker names, the most serious failure, now fixed. Before, 3 of 18 runs showed a quote under the
  wrong speaker: Daniel's "I honestly don't know who should own it, though." appeared as Emma's in
  A and B. It was not bad luck. Speech to text gives the same labels on every run, so every
  transcript of A, B and C had wrong names on some lines, and a run failed only when the model
  happened to quote one. I first filed this as a speech to text problem and listed the fix as a
  next step. That was wrong: the page showed a wrong name with full confidence, and the quotes are
  the core of the product. Two causes, both in our code:
  - Our code took the speaker of each sentence from Deepgram's utterance, which can carry the
    first sentence of the next speaker. Deepgram's labels on the words themselves were right in
    that case. Segments now take the label of most of their words, which fixed the Daniel quote.
  - The other wrong labels are on short sentences at turn changes ("Thank you.", "Good.",
    "I'm Kevin."). Nothing in the transcript tells who really said them, so the page now shows
    "Speaker unclear" when Deepgram's speaker confidence is below 0.7, and the checks do not accept
    such a segment as proof of a name or of an owner who commits themselves. The model sees these
    labels with a question mark ("S1?").
  - The eval now checks every transcript line too, not only quoted ones.
- The correct transcript changed one answer: with "I honestly don't know who should own it" now
  under Daniel and "Me neither" under Emma, the model sent the pricing page to Needs clarification
  as "Emma or Daniel?" in 4 of 5 runs of A (`eval/unsure-owner-rule/report.md`, 23 of 30 runs; that
  version also had a prompt rule about unsure owners, removed after a run of A alone showed it was
  not the cause). I added one general rule to the prompt: work whose owner the speakers explicitly
  leave undecided, with no person put forward, is a commitment with no owner, and the two speakers
  are not candidates just because they took part. A then passed 5 of 5.
- C, in the current eval: in 1 of 5 runs the rejected lunch was filed as cancelled, and in another
  one of the two open questions was missed. Run to run variance of the model; not fixed.
- The live demo in C, in the first eval (0 of 3): the model filed it as a deferred proposal, while
  the recording leaves open only who runs it. I added one general rule to the prompt: deferred
  means the work itself was put off, and an owner or deadline left open between named candidates
  needs clarification. C then passed 3 of 3 ("Who will run the live demo?", Kevin or Sam), and A's
  webinar stayed deferred.
- Before the eval: C was declined at first, because speech to text gave "I'm Kevin." to Laura's
  label, so Kevin's label never said his name. A name now also counts when the other speaker
  addresses that person by it ("Kevin, could you run it?"), with a position check in code.
- Thinking level `medium` (`eval/medium/report.md`, an earlier version): the list came sooner, but
  only 10 of 18 runs passed, mostly because the pricing page moved to Needs clarification. The
  default stays `high`.
- What worked as designed: the app's own checks caught model mistakes. In C, answers that resolved
  the date but still flagged it as needing date context went back to the model once and came back
  fixed (4 times in the current eval).

## Time to a useful result

Medians from `eval/report.md`, on Gemini's free tier, measured around the server functions (the
upload from the browser is not included):

- The transcript is on the page after 2.4 to 4.7 s for recordings of 0:26 to 2:30.
- The list follows after 10.1 s for 0:26 and 16.8 to 23.3 s for 1:41 to 2:30. Single runs of the
  2:30 recordings took 12.9 to 50.6 s, while the model's output size changed far less than that
  (`eval/runs.json`), so most of the spread is the free tier's speed.

## Cost per operation

List prices, even though the demo runs on Deepgram's free credit and Gemini's free tier. Every
price is in `lib/pricing.ts` with its source and the date it was read. Numbers are means from
`eval/report.md`.

| Part | Price | Recording A (2:30) |
|---|---|---|
| Recognition: Deepgram Nova-3, diarization included | $0.0043 per audio minute | $0.0108 |
| Reasoning: `gemini-3.5-flash-lite`, thinking `high` | $0.30 per million input tokens, $2.50 per million output tokens; thinking is billed as output | $0.0119 (2,033 tokens in, 4,511 out) |
| Retries | A retry after failed checks is a second model call, included above. The current eval made 24 calls for 20 extractions | |
| Speech | None in the app. Voicing the test set once with Deepgram Aura-2 ($0.030 per 1,000 characters) cost about $0.11 (WORKLOG) | |
| Intermediaries | None: the server calls Deepgram and Gemini directly | |
| Total variable cost | | $0.0227 (B $0.0233, C $0.0247, a decline for silence $0.0007) |
| Per audio minute | | $0.0090 (B $0.0094, C $0.0146) |

So a recording that gets a list costs about one to one and a half cents per audio minute. Speech to
text is a fixed $0.0043 of that. The model's part depends mostly on how much it writes and on
retries rather than on length, which is why the shorter C costs more per minute.

Hosting, separate: on Vercel Pro with 2 GB functions, the median request time of a recording that
gets a list (17.2 s) costs about $0.0001 of provisioned memory and less than $0.0001 for the two
invocations. Active CPU is at most $0.0006, since the functions mostly wait for Deepgram and
Gemini. The plan itself is $20 per seat per month. The current eval (30 runs) cost $0.4929 at list
prices.

## AI tools and models

- Building: Claude Code with Claude Opus 5.5 (`claude-opus-5-5`) wrote the plan, the code, the
  tests, the docs and the sample scripts, working in phases that I approved one by one. It also
  drafted the expected results from the scripts at my request, before any pipeline run on a
  sample; I reviewed and committed them, and they were not changed after that.
- In the product: Deepgram Nova-3 (speech to text with diarization) and Gemini
  `gemini-3.5-flash-lite` with thinking level `high` (extraction), on Gemini's free tier.
- For the test set: Deepgram Aura-2 voices (text to speech).
- Every case where model output was wrong is logged in `WORKLOG.md`. Examples of how it was caught:
  - Claude chose Deepgram's `smart_format` without checking it. The first live call turned "the
    first of March twenty twenty seven" into "03/01/2027": not verbatim, and read as 3 January in
    Europe. Caught by comparing the live transcript with the script; switched to `punctuate` and
    taught the checks to read dates and years in words.
  - Claude's first schema reused one Zod evidence field, so the JSON schema sent to the model kept
    one generic description and the model would not have been told what to cite for speakers or
    date context. Caught by printing the schema the SDK actually sends.
  - On sample C, Deepgram gave "I'm Kevin." to the other speaker, and the input was declined. The
    rule for names was widened, with my OK, to accept a direct address ("Thanks, Kevin."), with a
    position check in code. The eval shows the result before and after.
  - Claude read the wrong speaker names in the eval as a speech to text limit and moved the fix to
    next steps. Caught when the failure was pointed out in a review of the project. A look at
    Deepgram's raw output then showed that half of the problem was our own code (utterance labels
    instead of word labels); see What failed.

## Decisions and tradeoffs

- Quotes by segment id, checked by code. The model can be wrong about meaning, but not about what
  was said: every quote on the page is transcript text at its real time.
- Decline instead of guessing. Owners come from names, so a recording where the speakers cannot be
  named gets no list; the same for silence, more than two speakers and long audio.
- When unsure, ask. An item the recording supports in more than one way goes to Needs
  clarification with the candidate readings and their quotes, not to the agreed list.
- Transcript first. The transcript shows after a few seconds while the slower extraction runs.
- Verbatim over pretty. Dates stay in words as spoken, and a relative deadline ("by Friday") is
  flagged as needing date context unless the recording says the date.
- Free tier, so I did not have to pay for an API. Its terms shaped the product: the page warns not
  to upload real meetings (Google may use and review free tier content), and visitors from the
  EEA, Switzerland and the UK get a clear refusal (status 451), because the free tier may not be
  offered there. One environment variable lifts this on a paid key. Costs below are list prices
  anyway.
- Model chosen by latency. Larger Gemini models took 88 to 294 s on a 10-line test on the free
  tier (WORKLOG), too close to Vercel's 300 s limit with a retry, so the default is the fastest
  one. Its quality is what the eval measures.
- No accounts, no database, no stored audio. The transcript travels through the browser with an
  HMAC, so the extraction route only accepts transcripts this server produced.

## Security

- Keys stay on the server. The Deepgram and Gemini keys and the signing secret are read only in the
  API routes and never reach the browser.
- Only this server's transcripts reach the model. The HMAC on the transcript means nobody can use
  `/api/extract` to send their own text to Gemini.
- What was said is data, not instructions. The model returns segment ids and code turns them into
  quotes, so words in a recording cannot make the page show a quote that was not said. They could
  still mislead the model about what was agreed; the checks limit that but do not rule it out.
- Input is checked in the browser and again on the server: audio or video only, 4 MB, 3 minutes.
- The app keeps nothing: no accounts, no database, and the audio is not saved.
- Limits: the rate limits live in memory per server instance, and a signed transcript can be sent
  to `/api/extract` again (each time is a model call) until those limits stop it.

## Known limits

- Speaker labels come from diarization, which makes mistakes at turn changes, mostly on short
  sentences. The page shows "Speaker unclear" when Deepgram's speaker confidence is below 0.7. That
  threshold was chosen on the Deepgram output of samples A to D, which are synthetic voices with
  clean turns; it is not tested on real recordings. A wrong label with high confidence would still
  show a wrong name, and the eval would catch it only on the samples.
- About one quote in five shows "Speaker unclear" on the samples: the price of never showing a
  wrong name.
- Speech to text can mishear words ("can" for "could"), and the model only sees the transcript.
- The same input can give different answers on different runs, which is why the eval runs every
  sample several times.
- English only, exactly two speakers, names said in the recording, up to 3 minutes and 4 MB.
- Free tier: quota shared by everyone using the demo, occasional 503 "high demand" (retried), no
  service for EEA, Swiss and UK visitors.
- Rate limits live in memory per server instance: enough against accidental loops, not a quota.

## Next steps

- Measure a paid tier and a stronger model with the same eval, to trade latency for quality.
- Test the speaker confidence threshold on real recordings, and try to name more of the unclear
  sentences, for example from the audio itself.
- Run extraction two or three times and keep only what the runs agree on, at two or three times
  the model cost.
- More test recordings: real voices, noise, accents, people talking over each other, and a holdout
  set written after the prompt is frozen.
- Recording from the microphone, and export of the list.
- Fixes found in the final code reviews and left for later. Quick versions of the first three
  caused new problems and were taken back: keep the first answer when the retry fails without
  hiding the failure; accept files the browser has no type for without paying for long files it
  cannot play; keep "Dr." or "five p.m." inside one sentence without breaking the check for a name
  used to address someone. Also: an answer that breaks the schema gets no retry, and an item the
  checks move to Needs clarification keeps only a generic question.

## Reused components

Next.js 16.4.6, React 19.3.1, Zod 4.6.7 (schema and JSON schema), `@google/genai` 2.32.0, the
Deepgram REST API called with `fetch` (no SDK), Vitest 5.1.0, ESLint 9 with `eslint-config-next`,
tsx, and `@breezystack/lamejs` 1.2.7 (only to encode the sample MP3 files). No UI kit.

The Next.js config files follow a `create-next-app` 16.4.6 run, without its fonts and demo assets.
Everything else (the pipeline, the prompt, the checks, the UI, the eval and the test set) was
written for this project.

## Time spent

8 hours, plus 2 hours on 2026-12-04 for the speaker name fix (see What failed).
