# Performance

How many readings can the system take, and how long does an alert take to appear? Measured on 24 December 2026 with [k6](https://k6.io), using [`LoadTests/`](../LoadTests/ingestion.js).

## Target

**95% of alerts are visible in the API within 5 seconds of the sensor sending the reading, at up to 100 readings per second.** That is 6,000 fields sending one reading a minute. The test fails when the target is missed.

## Result

Each row is one 30 second run. Fifty sensors send at a fixed rate, each with its own key. At the same time, one more sensor at a time reports heavy rain, and the test polls the Alerts API until the alert is there.

| Readings per second | API answer, median | API answer, 95% within | Reading to alert, median | Reading to alert, 95% within | Alerts measured | Target |
|---:|---:|---:|---:|---:|---:|---|
| 50 | 8 ms | 17 ms | 0.7 s | 1.0 s | 23 | Met |
| 100 | 10 ms | 13 ms | 2.6 s | 3.9 s | 9 | Met |
| 150 | 16 ms | 255 ms | 5.9 s | 20.3 s | 3 | Missed |
| 200 | 25 ms | 85 ms | 27.9 s | 42.9 s | 2 | Missed |
| 400 | 14 ms | 171 ms | over 15 s | not measurable | 1 of 2 within 55 s | Missed |

No reading was refused or failed in any run. At 150 and 400 per second the test tool itself did not manage to send a few of them on time (22 and 283).

## What limits it

**The API is not the limit; the rule engine is.** While 400 readings per second arrived, the outbox was emptied as fast as it filled and the queue grew. The engine processed about 80 readings per second during the load and about 110 once it had ended.

The cause is a choice: one consumer handles the readings one at a time and in order, with several queries and one commit for each. Order matters, because a duration rule compares each reading with the one before.

This is also what the queue is for. Above the limit, readings are not lost and sensors do not wait: the alerts come later, and the engine catches up when the burst ends.

**If more were needed,** I would split the queue by field, so that several consumers work in parallel and each field keeps its order. Today it would add complexity without a user who needs it.

## Read these numbers with care

- Everything ran on one desktop computer: Ryzen 7 9800X3D, with 16 threads and 15 GB of memory for Docker. The load generator, SQL Server, RabbitMQ and the APIs shared it.
- The APIs were Debug builds, because the [sign-in without a password](decisions.md#11-add-a-development-only-sign-in) exists only there.
- The runs are short and each was done once. The higher the rate, the fewer alerts were measured: look at the size of the change, not at the decimals.
- The databases were almost empty. Behaviour with months of readings was not measured.

## Run it

It needs Docker and Bash (Git Bash on Windows). It builds a separate copy of the system, with its own databases and no published port, and deletes only that copy at the end:

```bash
LoadTests/run.sh 50 100
```
