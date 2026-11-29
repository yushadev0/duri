import { describe, expect, it } from "vitest";
import { chosenHeight, estimate, heightLabel, heightsFor, secondsLeft, STANDARD_HEIGHTS, type Draft, type Info, type Job } from "./store";

const info: Info = {
  url: "https://www.youtube.com/watch?v=x",
  title: "Clip",
  uploader: null,
  duration: 60,
  thumbnail: null,
  site: "Youtube",
  qualities: [
    { height: 1080, size: 9_000 },
    { height: 720, size: 5_000 },
    { height: 90, size: 10 },
  ],
  audioSize: 700,
  entries: null,
  focus: null,
};

const draft = (patch: Partial<Draft>): Draft => ({
  url: info.url,
  info,
  error: null,
  kind: "video",
  quality: "best",
  audioFormat: "mp3",
  selected: [],
  ...patch,
});

describe("video store", () => {
  it("offers the page's heights, or standard ones for a playlist", () => {
    expect(heightsFor(info)).toEqual([1080, 720]);
    expect(heightsFor({ ...info, entries: [] })).toEqual(STANDARD_HEIGHTS);
    expect(heightsFor(null)).toEqual([]);
  });

  it("falls back to the best when the remembered height isn't there", () => {
    expect(chosenHeight(draft({ quality: 720 }))).toBe(720);
    expect(chosenHeight(draft({ quality: 2160 }))).toBeNull();
  });

  it("estimates the size of the choice", () => {
    expect(estimate(draft({}))).toBe(9_000);
    expect(estimate(draft({ quality: 720 }))).toBe(5_000);
    expect(estimate(draft({ kind: "audio" }))).toBe(700);
    expect(estimate(draft({ info: { ...info, entries: [] } }))).toBeNull();
  });

  it("labels heights and guesses the time left", () => {
    expect(heightLabel(2160)).toBe("2160p 4K");
    expect(heightLabel(720)).toBe("720p");
    const job = { status: "running", finishing: false, total: 1000, downloaded: 400, speed: 100 } as Job;
    expect(secondsLeft(job)).toBe(6);
    expect(secondsLeft({ ...job, speed: 0 })).toBeNull();
    expect(secondsLeft({ ...job, finishing: true })).toBeNull();
  });
});
