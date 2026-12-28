import { http } from "msw";

import { server } from "@/test/msw-server";
import { sseResponse } from "@/test/sse";

import { streamJobEvents, toJobEvent } from "./job-events";

import type { JobEvent } from "./job-state";

describe("toJobEvent", () => {
  it("progress は % と書き出し済みの秒数と速度にする", () => {
    // Arrange / Act
    const event = toJobEvent({
      event: "progress",
      data: '{"percent": 12.5, "out_time_seconds": 3.2, "speed": "1.5x"}',
    });

    // Assert
    expect(event).toStrictEqual({
      type: "progress",
      percent: 12.5,
      outTimeSeconds: 3.2,
      speed: "1.5x",
    });
  });

  it("progress の % が null なら % を持たない", () => {
    // Arrange / Act
    const event = toJobEvent({
      event: "progress",
      data: '{"percent": null, "out_time_seconds": 3, "speed": "1x"}',
    });

    // Assert
    expect(event).toStrictEqual({ type: "progress", outTimeSeconds: 3, speed: "1x" });
  });

  it("log は 1 行の文字列にする", () => {
    // Arrange / Act / Assert
    expect(toJobEvent({ event: "log", data: '{"line": "frame=10"}' })).toStrictEqual({
      type: "log",
      line: "frame=10",
    });
  });

  it("status の succeeded は、できたファイルの一覧を持つ", () => {
    // Arrange / Act / Assert
    expect(
      toJobEvent({
        event: "status",
        data: '{"status": "succeeded", "output_files": ["/v/a_001.mp4", "/v/a_002.mp4"]}',
      }),
    ).toStrictEqual({
      type: "status",
      status: "succeeded",
      outputFiles: ["/v/a_001.mp4", "/v/a_002.mp4"],
    });
  });

  it("status の failed は、エラーの文と詳細を持つ", () => {
    // Arrange / Act
    const event = toJobEvent({
      event: "status",
      data: '{"status": "failed", "error": {"message": "失敗", "detail": "stderr"}}',
    });

    // Assert
    expect(event).toStrictEqual({
      type: "status",
      status: "failed",
      error: { message: "失敗", detail: "stderr" },
    });
  });

  it("status のエラーの詳細が null なら詳細を持たない", () => {
    // Arrange / Act
    const event = toJobEvent({
      event: "status",
      data: '{"status": "failed", "error": {"message": "失敗", "detail": null}}',
    });

    // Assert
    expect(event).toStrictEqual({ type: "status", status: "failed", error: { message: "失敗" } });
  });

  it.each([
    ["知らないイベント名", { event: "hello", data: "{}" }],
    ["JSON でない data", { event: "log", data: "frame=10" }],
    ["項目が足りない data", { event: "progress", data: '{"percent": 1}' }],
    ["知らない status", { event: "status", data: '{"status": "paused"}' }],
  ])("%s は読み飛ばす（undefined）", (_label, message) => {
    // Arrange / Act / Assert
    expect(toJobEvent(message)).toBeUndefined();
  });
});

describe("streamJobEvents", () => {
  it("SSE のイベントを届いた順に渡し、流し終わったら resolve する", async () => {
    // Arrange
    server.use(
      http.get("/api/jobs/:jobId/events", ({ params }) =>
        params["jobId"] === "job-1"
          ? sseResponse([
              ["status", { status: "running" }],
              ["log", { line: "frame=1" }],
              ["status", { status: "succeeded" }],
            ])
          : new Response(undefined, { status: 404 }),
      ),
    );
    const received: JobEvent[] = [];

    // Act
    await streamJobEvents(
      "job-1",
      (event) => {
        received.push(event);
      },
      new AbortController().signal,
    );

    // Assert
    expect(received).toStrictEqual([
      { type: "status", status: "running" },
      { type: "log", line: "frame=1" },
      { type: "status", status: "succeeded" },
    ]);
  });

  it("API がエラーを返したら reject する", async () => {
    // Arrange
    server.use(http.get("/api/jobs/:jobId/events", () => new Response(undefined, { status: 404 })));

    // Act / Assert
    await expect(
      streamJobEvents(
        "job-1",
        () => {
          // 何も届かない
        },
        new AbortController().signal,
      ),
    ).rejects.toThrow("404");
  });
});
