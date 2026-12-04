import { describe, expect, it } from "vitest";
import { formatTime } from "../lib/format";
import { buildTranscript, checkInput, type DeepgramResponse } from "../lib/transcript";

// Times are halves so the expected values below are exact. Every word carries its own speaker
// label and confidence, as in Deepgram's response.
const word = (text: string, start: number, speaker: number, confidence = 0.9) => ({
  word: text.toLowerCase(),
  punctuated_word: text,
  start,
  end: start + 0.5,
  speaker,
  speaker_confidence: confidence,
});

type Utterance = NonNullable<DeepgramResponse["results"]["utterances"]>[number];
function response(duration: number, utterances: Utterance[]): DeepgramResponse {
  return { metadata: { duration }, results: { utterances } };
}

describe("buildTranscript", () => {
  it("splits utterances into sentences and keeps the speaker of each", () => {
    const t = buildTranscript(
      response(20, [
        { speaker: 0, words: [word("Hi,", 0, 0), word("I'm", 0.5, 0), word("Dana.", 1, 0), word("Ready?", 2, 0)] },
        { speaker: 1, words: [word("Yes", 4, 1), word("I", 4.5, 1), word("am", 5, 1)] },
      ]),
    );
    expect(t.segments).toEqual([
      { id: 1, speaker: 0, speakerConfidence: 0.9, start: 0, end: 1.5, text: "Hi, I'm Dana." },
      { id: 2, speaker: 0, speakerConfidence: 0.9, start: 2, end: 2.5, text: "Ready?" },
      { id: 3, speaker: 1, speakerConfidence: 0.9, start: 4, end: 5.5, text: "Yes I am" },
    ]);
    expect(t.speakers).toEqual([0, 1]);
    expect(t.durationSec).toBe(20);
  });

  it("continues a sentence across utterances of the same speaker, never across speakers", () => {
    const t = buildTranscript(
      response(20, [
        { speaker: 1, words: [word("Today", 0, 1)] },
        { speaker: 1, words: [word("is", 1, 1), word("Monday,", 1.5, 1)] },
        { speaker: 1, words: [word("so", 3, 1), word("soon.", 3.5, 1)] },
        { speaker: 0, words: [word("Okay", 6, 0)] },
        { speaker: 1, words: [word("Right.", 8, 1)] },
      ]),
    );
    expect(t.segments.map((s) => [s.speaker, s.text])).toEqual([
      [1, "Today is Monday, so soon."],
      [0, "Okay"],
      [1, "Right."],
    ]);
  });

  // Seen on samples A and B: Deepgram put the next speaker's first sentence into the previous
  // utterance, but labelled its words with the right speaker.
  it("takes the speaker from the words, not from the utterance", () => {
    const t = buildTranscript(
      response(20, [
        { speaker: 1, words: [word("Agreed.", 0, 1)] },
        { speaker: 0, words: [word("I", 1, 1), word("don't", 1.5, 1), word("know.", 2, 1, 0.4), word("Me", 3, 0), word("neither.", 3.5, 0)] },
      ]),
    );
    expect(t.segments.map((s) => [s.speaker, s.speakerConfidence, s.text])).toEqual([
      [1, 0.9, "Agreed."],
      [1, 0.4, "I don't know."],
      [0, 0.9, "Me neither."],
    ]);
  });

  it("gives the segment to the speaker with most of its time, with confidence 0 when the words disagree", () => {
    const t = buildTranscript(response(5, [{ speaker: 0, words: [word("So", 0, 0), word("not", 0.5, 1), word("much", 1, 0), word("time.", 1.5, 0)] }]));
    expect(t.segments[0]).toMatchObject({ speaker: 0, speakerConfidence: 0 });
  });

  it("uses the lowest word confidence, rounded to two decimals", () => {
    const t = buildTranscript(response(5, [{ speaker: 0, words: [word("Thank", 0, 0, 0.98), word("you.", 0.5, 0, 0.4812)] }]));
    expect(t.segments[0].speakerConfidence).toBe(0.48);
  });

  it("uses the plain word when there is no punctuated form", () => {
    const t = buildTranscript(response(5, [{ speaker: 0, words: [{ word: "okay", start: 0, end: 0.4, speaker: 0, speaker_confidence: 1 }] }]));
    expect(t.segments[0].text).toBe("okay");
  });

  it("returns no segments when Deepgram heard nothing", () => {
    expect(buildTranscript({ metadata: { duration: 10 }, results: {} }).segments).toEqual([]);
  });
});

describe("checkInput", () => {
  const two = buildTranscript(
    response(60, [
      { speaker: 0, words: [word("Hello.", 0, 0)] },
      { speaker: 1, words: [word("Hi.", 2, 1)] },
    ]),
  );

  it("accepts two speakers within the limit, including the 0.5 s tolerance", () => {
    expect(checkInput(two)).toBeNull();
    expect(checkInput({ ...two, durationSec: 180.4 })).toBeNull();
  });

  it("declines audio longer than 3 minutes", () => {
    expect(checkInput({ ...two, durationSec: 180.6 })?.reason).toBe("too_long");
  });

  it("declines audio without speech", () => {
    expect(checkInput({ durationSec: 10, speakers: [], segments: [] })?.reason).toBe("no_speech");
  });

  it("declines one speaker and three speakers", () => {
    expect(checkInput({ ...two, speakers: [0] })?.reason).toBe("speaker_count");
    expect(checkInput({ ...two, speakers: [0, 1, 2] })?.reason).toBe("speaker_count");
  });
});

describe("formatTime", () => {
  it("formats seconds as m:ss", () => {
    expect(formatTime(75.4)).toBe("1:15");
    expect(formatTime(5)).toBe("0:05");
  });
});
