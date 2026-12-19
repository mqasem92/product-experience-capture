# Performance

Measured on one Windows 11 laptop. Nothing was measured on a Mac. Nothing was rerun to write this page.

## Limits

| | Limit | Checked by |
|---|---|---|
| Delay added to a click (p95), page of 15,800 elements and 400 shadow roots | 50 ms | `capture.test.js`, every release |
| The same, longest | 150 ms | the same |
| Visual similarity of a redrawn screen | 99.5 % | `capture.test.js` |
| Export, 71 screens | 10 s, 200 MB above idle | by hand |
| Export, 213 screens | 15 s | by hand |
| Recording for 30 minutes | nothing lost | by hand |

## Baseline

| | Result | Version |
|---|---|---|
| Delay on a click (p95), ordinary product pages | 7.5 ms | before 0.1.0, real use |
| Delay on a click (p95), heavy page, idle computer | Chromium 24–36 ms, Brave 24–45 ms, Edge 40–49 ms | 0.3.1–0.3.4 |
| … latest | Chromium **28 ms** | 1.0.1 |
| Visual similarity | 99.94–99.95 % | 0.1.0–1.0.0 |
| Export, 71 screens | 0.7–0.9 s, 118–170 MB above idle | 0.3.1–0.3.4 |
| Export, 213 screens | 1.4–1.9 s, 177–225 MB above idle | 0.3.1–0.3.4 |
| 30 minutes: 133 actions, 137 screens | Nothing lost; extension process 31–49 MB | 0.3.1 |
| Size of real recordings | 8.9 MB for 26 screens | 0.1.0 |
| Size of the heavy page, compressed | 79 KB | 0.1.0 |

Long recording and export were not repeated for 1.0.0 and 1.0.1: their code did not change.

## Deviations

| Deviation | Measured | Status |
|---|---|---|
| **Edge is at the click limit** | Final 1.0.0 run, computer in use: p95 53, 51 and 73 ms. Idle, earlier: 40–49 ms | Accepted for 1.0.0 and 1.1.0 |
| **Edge and Brave over it for 1.1.0** | p95 Edge 66–103, Brave 52–58 ms, with the CPU about 10 % busy. 1.0.2, alternating on the same computer that day, was as slow ([record](TESTING.md#validation-record)) | Accepted for 1.1.0: not caused by the change |
| **A busy computer exceeds it in every browser** | 195–300 ms at 60–90 % load. For 1.0.0, Chromium failed at 59–73 ms, then passed at 44 ms when the computer was quieter | Accepted. The same code in 0.3.4 and 1.0.0 slowed alike |
| **213 screens use more than 200 MB** | up to 225 MB above idle | Accepted; the limit is for 71 screens |

The limit was not loosened. Packaging measures the delay alone, in a fresh browser, up to three times: other programs can spoil a measurement, never improve it.

## What costs time, and what was done

| Cost | Approach |
|---|---|
| **A snapshot blocks the page** while it is taken | One synchronous walk. What happens to an attribute is decided once per name; a plain element is asked once for a closed shadow root; stylesheet text is cached. This took p95 from 70 to 27 ms in the first phase |
| Turning a snapshot into text and sending it | After the page has had the event |
| Equal screens | Stored once, by SHA-256 |
| Export memory (494 MB for 71 screens in 0.2.0) | Screens are stored compressed and copied into the ZIP as they are; references are read as a stream; one file at a time |
| The preview | Each file is read once and shared by all screens |

## Measuring again

```sh
node --test --test-name-pattern="delay added" tests/browser/capture.test.js     # close other programs first
```

Compare with an older version on the **same** computer at the same time, not with the table: `PXC_EXTENSION=<folder of the older version>`.
Every stored screen carries its own timing; **Settings > About > Technical report** summarizes those of the last recording.
