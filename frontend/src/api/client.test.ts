import { http, HttpResponse } from "msw";

import { server } from "@/test/msw-server";

import { apiClient, withJsonContentType } from "./client";

describe("withJsonContentType", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "本文の無い %s には Content-Type: application/json を付ける",
    (method) => {
      // Arrange
      const request = new Request("http://localhost/api/x", { method });

      // Act
      const result = withJsonContentType(request);

      // Assert
      expect(result.headers.get("Content-Type")).toBe("application/json");
    },
  );

  it("GET には Content-Type を付けない", () => {
    // Arrange
    const request = new Request("http://localhost/api/x");

    // Act
    const result = withJsonContentType(request);

    // Assert
    expect(result.headers.has("Content-Type")).toBe(false);
  });
});

describe("apiClient", () => {
  it("本文の無いキャンセルの POST でも Content-Type: application/json を付けて送る", async () => {
    // Arrange
    let contentType: string | undefined = "（届いていない）";
    server.use(
      http.post("/api/jobs/:jobId/cancel", ({ request }) => {
        contentType = request.headers.get("Content-Type") ?? undefined;
        return new HttpResponse(undefined, { status: 204 });
      }),
    );

    // Act
    await apiClient.POST("/api/jobs/{job_id}/cancel", { params: { path: { job_id: "job-1" } } });

    // Assert
    expect(contentType).toBe("application/json");
  });

  it("本文のある POST は JSON として送る", async () => {
    // Arrange
    let received: unknown;
    let contentType: string | undefined;
    server.use(
      http.post("/api/probe", async ({ request }) => {
        contentType = request.headers.get("Content-Type") ?? undefined;
        received = await request.json();
        return HttpResponse.json({ errors: [] }, { status: 422 });
      }),
    );

    // Act
    await apiClient.POST("/api/probe", { body: { path: "/videos/a.mp4" } });

    // Assert
    expect(contentType).toBe("application/json");
    expect(received).toStrictEqual({ path: "/videos/a.mp4" });
  });
});
