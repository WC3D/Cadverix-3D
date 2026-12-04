import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/sketchforge-mcp/route";

const originalEnvironment = {
  nodeEnv: process.env.NODE_ENV,
  desktop: process.env.CADVERIX_DESKTOP,
  token: process.env.CADVERIX_MCP_TOKEN,
};

afterEach(() => {
  process.env.NODE_ENV = originalEnvironment.nodeEnv;
  process.env.CADVERIX_DESKTOP = originalEnvironment.desktop;
  process.env.CADVERIX_MCP_TOKEN = originalEnvironment.token;
});

describe("packaged desktop MCP route", () => {
  it("accepts the real loopback Host when Next normalizes its internal URL", async () => {
    process.env.NODE_ENV = "development";
    const response = await GET(new Request("http://localhost:3000/api/cadverix-mcp", {
      headers: { Host: "127.0.0.1:3000", Origin: "http://127.0.0.1:3000", "Sec-Fetch-Site": "same-origin" },
    }));
    expect(response.status).toBe(200);
  });
  it.each([
    { Host: "127.0.0.1:3000", Origin: "http://localhost:3000" },
    { Host: "attacker.example:3000", Origin: "http://attacker.example:3000" },
    { Host: "127.0.0.1:4000", Origin: "http://127.0.0.1:4000" },
    { Host: "localhost:3000@attacker.example", Origin: "http://attacker.example" },
    { Host: "localhost:3000/path", Origin: "http://localhost:3000" },
    { Host: "localhost:3000", Origin: "http://localhost:3000", "Sec-Fetch-Site": "cross-site" },
    { Origin: "http://127.0.0.1:3000", "X-Forwarded-Host": "127.0.0.1:3000" },
  ])("does not relax origin validation for headers %j", async (headers) => {
    process.env.NODE_ENV = "development";
    expect((await GET(new Request("http://localhost:3000/api/cadverix-mcp", { headers }))).status).toBe(403);
  });
  it("rejects a non-local request URL even with a forged local Host", async () => {
    process.env.NODE_ENV = "development";
    expect((await GET(new Request("http://attacker.example:3000/api/cadverix-mcp", {
      headers: { Host: "localhost:3000", Origin: "http://localhost:3000" },
    }))).status).toBe(403);
  });
  it("requires the per-launch bearer token in production", async () => {
    process.env.NODE_ENV = "production";
    process.env.CADVERIX_DESKTOP = "1";
    process.env.CADVERIX_MCP_TOKEN = "test-desktop-capability";

    const unauthorized = await GET(new Request("http://127.0.0.1:62158/api/cadverix-mcp"));
    expect(unauthorized.status).toBe(401);

    const authorized = await GET(new Request("http://127.0.0.1:62158/api/cadverix-mcp", {
      headers: { Authorization: "Bearer test-desktop-capability" },
    }));
    expect(authorized.status).toBe(200);
  });

  it("rejects non-local origins even when they know the token", async () => {
    process.env.NODE_ENV = "production";
    process.env.CADVERIX_DESKTOP = "1";
    process.env.CADVERIX_MCP_TOKEN = "test-desktop-capability";

    const response = await GET(new Request("http://127.0.0.1:62158/api/cadverix-mcp", {
      headers: {
        Authorization: "Bearer test-desktop-capability",
        Origin: "https://attacker.example",
      },
    }));
    expect(response.status).toBe(403);
  });
});
